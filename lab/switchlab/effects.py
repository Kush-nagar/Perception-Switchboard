"""The statistics that analyze, models and power share: one effect, tested across people and across scenes.

Every person sees every scene once, in one of the four versions. So ratings of one person are related, and so are
ratings of one scene. A test that counts single ratings would call almost anything significant.
"""
import numpy as np
from scipy import stats

# How each effect is read from the four cells (warm+calm, warm+tense, cold+calm, cold+tense).
CELLS = [("warm", "calm"), ("warm", "tense"), ("cold", "calm"), ("cold", "tense")]
EFFECTS = {
    "light": [0.5, 0.5, -0.5, -0.5],
    "sound": [0.5, -0.5, 0.5, -0.5],
    "both": [1, 0, 0, -1],
    "interaction": [1, -1, -1, 1],
}
MEANING = {
    "light": "warm minus cold light",
    "sound": "calm minus tense sound",
    "both": "warm and calm minus cold and tense",
    "interaction": "extra change when both go together, beyond light plus sound",
}
ALPHA = 0.05


def cell_of(light, sound) -> np.ndarray:
    return np.array([CELLS.index(pair) for pair in zip(light, sound)])


def _dummies(codes) -> np.ndarray:
    return (np.asarray(codes)[:, None] == np.unique(codes)).astype(float)


def _factors(cell) -> np.ndarray:
    light, sound = np.where(cell < 2, 0.5, -0.5), np.where(cell % 2 == 0, 0.5, -0.5)
    return np.column_stack([light, sound, light * sound])


class Design:
    """Who rated which scene in which version. Holds the matrices that turn ratings into effects, so that many
    made-up studies with one design cost one setup. Ratings may be one column or one column per made-up study."""

    def __init__(self, person, scene, cell):
        self.person, self.scene, self.cell = (np.unique(x, return_inverse=True)[1] for x in (person, scene, cell))
        self.cell = np.asarray(cell)
        n, who, where, factors = len(self.cell), _dummies(person), _dummies(scene), _factors(self.cell)
        self.x = np.column_stack([who, where, factors])
        solve = np.linalg.pinv(self.x)
        light, sound, extra = solve[-3:]
        self.estimate = {"light": light, "sound": sound, "both": light + sound, "interaction": extra}
        # Ratings without the habits of the person and the level of the scene.
        self.adjust = np.eye(n) - self.x[:, :-3] @ solve[:-3]
        self.by_person, self.by_scene = self._contrasts(self.person), self._contrasts(self.scene)
        # What is left when every person and every scene may have an own level and own effects: plain rating noise.
        full = np.column_stack([d * f for d in (who, where) for f in (1, factors[:, :1], factors[:, 1:2])])
        basis = np.linalg.svd(full, full_matrices=False)
        basis = basis[0][:, basis[1] > 1e-9 * basis[1][0]]
        self.noise_basis, self.noise_df = basis, n - basis.shape[1]

    def fit(self, y, weight) -> np.ndarray:
        """Everyone's level, every scene's level and the three factors, for ratings that count `weight` times."""
        xw = self.x * weight[:, None]
        # The tiny ridge only settles columns that the weights leave empty.
        return np.linalg.solve(self.x.T @ xw + 1e-8 * np.eye(self.x.shape[1]), xw.T @ y)

    def _contrasts(self, unit) -> dict[str, np.ndarray]:
        """One row per person or scene. A unit that lacks a needed cell is left out of that effect."""
        cells = np.stack([[(unit == u) & (self.cell == c) for c in range(4)] for u in range(unit.max() + 1)]).astype(float)
        count = cells.sum(axis=2)
        means = cells / np.maximum(count, 1)[:, :, None]
        out = {}
        for name, weights in EFFECTS.items():
            weights = np.array(weights)
            ok = (count[:, weights != 0] > 0).all(axis=1)
            out[name] = (np.einsum("c,ucn->un", weights, means[ok])) @ self.adjust
        return out

    def noise(self, y) -> np.ndarray:
        """Variance of plain rating noise, or 0 when there are too few ratings to tell."""
        if self.noise_df <= 0:
            return np.zeros(np.shape(y)[1:])
        return (np.sum(y**2, axis=0) - np.sum((self.noise_basis.T @ y) ** 2, axis=0)) / self.noise_df

    def test(self, y, effect) -> dict:
        """The estimate with three p-values. `found` needs all of them.

        The test across people cannot see that scenes differ, and the test across scenes cannot see that people
        differ. When both differ a lot, passing the two is still too easy, so the third adds up both sources
        (a quasi-F test of the crossed design).
        """
        estimate = self.estimate[effect] @ y
        result, spread = {"estimate": estimate}, {}
        for side, rows in (("people", self.by_person[effect]), ("scenes", self.by_scene[effect])):
            k = len(rows)
            if k < 2:
                result[f"p_{side}"], spread[side] = np.ones_like(estimate), (np.full_like(estimate, np.inf), 1)
            else:
                values = rows @ y
                var = values.var(axis=0, ddof=1) / k
                result[f"p_{side}"] = _p(values.mean(axis=0), var, k - 1)
                spread[side] = (var, k - 1)
            result[f"n_{side}"] = k
        (a, da), (b, db) = spread["people"], spread["scenes"]
        e = self.noise(y) * np.sum(self.estimate[effect] ** 2)
        total = np.maximum(a + b - e, np.maximum(a, b))
        with np.errstate(invalid="ignore", divide="ignore"):
            df = np.nan_to_num(total**2 / (a**2 / da + b**2 / db + e**2 / max(self.noise_df, 1)), nan=1)
        result["p_together"] = _p(estimate, total, np.clip(df, 1, None))
        result["both_hold"] = (result["p_people"] < ALPHA) & (result["p_scenes"] < ALPHA)
        result["found"] = result["both_hold"] & (result["p_together"] < ALPHA)
        return result


def _p(mean, var, df) -> np.ndarray:
    with np.errstate(invalid="ignore", divide="ignore"):
        t = np.abs(mean) / np.sqrt(var)
    return np.where(np.abs(mean) < 1e-9, 1.0, 2 * stats.t.sf(np.nan_to_num(t, nan=0.0, posinf=1e9), df))


def draws(people: int, scenes: int, n: int, seed: int):
    """Resampled people and scenes: how often each is in the draw. Never resamples single ratings."""
    rng = np.random.default_rng(seed)
    return rng.multinomial(people, np.full(people, 1 / people), n), rng.multinomial(scenes, np.full(scenes, 1 / scenes), n)


def resample(design: Design, y, n=2000, seed=0) -> dict[str, np.ndarray]:
    """Every effect, estimated again in n draws of people and scenes."""
    people, scenes = draws(design.person.max() + 1, design.scene.max() + 1, n, seed)
    out = np.empty((n, 3))
    for i in range(n):
        out[i] = design.fit(y, people[i][design.person] * scenes[i][design.scene])[-3:]
    return {"light": out[:, 0], "sound": out[:, 1], "both": out[:, 0] + out[:, 1], "interaction": out[:, 2]}


def interval(values, center=None) -> list[float] | None:
    """The middle 95% of the draws. Errors and spreads come out larger in every resample than in the sample itself,
    so for those `center` moves the draws back onto the estimate."""
    values = np.asarray(values, float)
    values = values[np.isfinite(values)]
    if len(values) < 100:
        return None
    low, middle, high = np.percentile(values, [2.5, 50, 97.5])
    shift = 0 if center is None else center - middle
    return [float(low + shift), float(high + shift)]
