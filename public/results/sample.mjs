// Written by tools/results-sample.mjs, never by hand. The people and the AI viewers in `report` are SIMULATED.
export default {
 "report": {
  "made_up": {
   "people": true,
   "viewers": true
  },
  "study": {
   "id": "sim-1",
   "status": "closed",
   "frozen_at": "2026-01-01T00:00:00.000Z"
  },
  "stamp": {
   "data_sha256": "847fe767c42c42215a1e03adca9007ee2d59554996fd1fc564ed0361a6f14208",
   "commit": "cad93f382d8495fb1ed91202460b15acd2dc8a22",
   "uncommitted_changes": false
  },
  "notes": [],
  "sample": {
   "people": 40,
   "people_joined": 42,
   "scenes": 12,
   "trials": 480,
   "people_excluded": {
    "did not finish": 2,
    "failed the attention check": 0,
    "gave one number to everything": 0,
    "too few usable trials": 0
   },
   "trials_excluded": {
    "sound did not play": 0,
    "too fast": 0,
    "too slow": 0
   }
  },
  "effects": [
   {
    "question": "inviting",
    "effect": "light",
    "meaning": "warm minus cold light",
    "primary": false,
    "estimate": 0.729167,
    "interval": [
     0.234253,
     1.199087
    ],
    "verdict": "found",
    "n_people": 40,
    "n_scenes": 12,
    "n_ratings": 480
   },
   {
    "question": "inviting",
    "effect": "sound",
    "meaning": "calm minus tense sound",
    "primary": true,
    "estimate": 0.695833,
    "interval": [
     -0.004142,
     1.324712
    ],
    "verdict": "found",
    "n_people": 40,
    "n_scenes": 12,
    "n_ratings": 480
   },
   {
    "question": "inviting",
    "effect": "both",
    "meaning": "warm and calm minus cold and tense",
    "primary": false,
    "estimate": 1.425,
    "interval": [
     0.49982,
     2.311455
    ],
    "verdict": "found",
    "n_people": 40,
    "n_scenes": 12,
    "n_ratings": 480
   },
   {
    "question": "inviting",
    "effect": "interaction",
    "meaning": "extra change when both go together, beyond light plus sound",
    "primary": false,
    "estimate": -0.041667,
    "interval": [
     -0.970871,
     0.9841
    ],
    "verdict": "not found",
    "n_people": 40,
    "n_scenes": 12,
    "n_ratings": 480
   },
   {
    "question": "bright",
    "effect": "light",
    "meaning": "warm minus cold light",
    "primary": false,
    "estimate": 1.583333,
    "interval": [
     1.014173,
     2.153046
    ],
    "verdict": "found",
    "n_people": 40,
    "n_scenes": 12,
    "n_ratings": 480
   },
   {
    "question": "bright",
    "effect": "sound",
    "meaning": "calm minus tense sound",
    "primary": false,
    "estimate": -0.1,
    "interval": [
     -0.720264,
     0.485317
    ],
    "verdict": "not found",
    "n_people": 40,
    "n_scenes": 12,
    "n_ratings": 480
   },
   {
    "question": "bright",
    "effect": "both",
    "meaning": "warm and calm minus cold and tense",
    "primary": false,
    "estimate": 1.483333,
    "interval": [
     0.697322,
     2.240407
    ],
    "verdict": "found",
    "n_people": 40,
    "n_scenes": 12,
    "n_ratings": 480
   },
   {
    "question": "bright",
    "effect": "interaction",
    "meaning": "extra change when both go together, beyond light plus sound",
    "primary": false,
    "estimate": 0.4,
    "interval": [
     -0.827756,
     1.597219
    ],
    "verdict": "not found",
    "n_people": 40,
    "n_scenes": 12,
    "n_ratings": 480
   }
  ],
  "questions": {
   "inviting": {
    "scores": {
     "fake:sim-hears": {
      "kind": "viewer",
      "hears": true,
      "spread": {
       "ratio": 0.545767,
       "interval": [
        0.497744,
        0.608096
       ]
      },
      "shift": {
       "light": {
        "predicted": 1.295417,
        "actual": 0.729167,
        "by_scene": [
         {
          "scene": "sim-scene-01",
          "predicted": 1.28,
          "actual": 0.4625,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-02",
          "predicted": 1.305,
          "actual": 0.2875,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-03",
          "predicted": 1.285,
          "actual": 0.8375,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-04",
          "predicted": 1.3,
          "actual": 1.1125,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-05",
          "predicted": 1.3,
          "actual": 1.2625,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-06",
          "predicted": 1.3,
          "actual": 0.6875,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-07",
          "predicted": 1.31,
          "actual": 0.4375,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-08",
          "predicted": 1.31,
          "actual": 1.0125,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-09",
          "predicted": 1.285,
          "actual": 0.3625,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-10",
          "predicted": 1.28,
          "actual": 0.4375,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-11",
          "predicted": 1.29,
          "actual": 1.5375,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-12",
          "predicted": 1.3,
          "actual": 0.3125,
          "n_ratings": 40
         }
        ]
       },
       "sound": {
        "predicted": 0.23625,
        "actual": 0.695833,
        "by_scene": [
         {
          "scene": "sim-scene-01",
          "predicted": 0.23,
          "actual": 0.945833,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-02",
          "predicted": 0.245,
          "actual": 0.454167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-03",
          "predicted": 0.245,
          "actual": 0.345833,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-04",
          "predicted": 0.24,
          "actual": 1.754167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-05",
          "predicted": 0.24,
          "actual": 2.245833,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-06",
          "predicted": 0.24,
          "actual": -0.845833,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-07",
          "predicted": 0.22,
          "actual": -0.454167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-08",
          "predicted": 0.24,
          "actual": 1.154167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-09",
          "predicted": 0.225,
          "actual": -0.354167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-10",
          "predicted": 0.22,
          "actual": 0.604167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-11",
          "predicted": 0.25,
          "actual": 1.445833,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-12",
          "predicted": 0.24,
          "actual": 1.054167,
          "n_ratings": 40
         }
        ]
       }
      }
     },
     "fake:sim-sees-only": {
      "kind": "viewer",
      "hears": false,
      "spread": {
       "ratio": 0.681122,
       "interval": [
        0.623397,
        0.757052
       ]
      },
      "shift": {
       "light": {
        "predicted": 0.905833,
        "actual": 0.729167,
        "by_scene": [
         {
          "scene": "sim-scene-01",
          "predicted": 0.93,
          "actual": 0.4625,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-02",
          "predicted": 0.91,
          "actual": 0.2875,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-03",
          "predicted": 0.87,
          "actual": 0.8375,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-04",
          "predicted": 0.91,
          "actual": 1.1125,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-05",
          "predicted": 0.94,
          "actual": 1.2625,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-06",
          "predicted": 0.88,
          "actual": 0.6875,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-07",
          "predicted": 0.94,
          "actual": 0.4375,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-08",
          "predicted": 0.88,
          "actual": 1.0125,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-09",
          "predicted": 0.88,
          "actual": 0.3625,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-10",
          "predicted": 0.94,
          "actual": 0.4375,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-11",
          "predicted": 0.93,
          "actual": 1.5375,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-12",
          "predicted": 0.86,
          "actual": 0.3125,
          "n_ratings": 40
         }
        ]
       },
       "sound": {
        "predicted": 0,
        "actual": 0.695833,
        "by_scene": [
         {
          "scene": "sim-scene-01",
          "predicted": 0,
          "actual": 0.945833,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-02",
          "predicted": 0,
          "actual": 0.454167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-03",
          "predicted": 0,
          "actual": 0.345833,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-04",
          "predicted": 0,
          "actual": 1.754167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-05",
          "predicted": 0,
          "actual": 2.245833,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-06",
          "predicted": 0,
          "actual": -0.845833,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-07",
          "predicted": 0,
          "actual": -0.454167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-08",
          "predicted": 0,
          "actual": 1.154167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-09",
          "predicted": 0,
          "actual": -0.354167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-10",
          "predicted": 0,
          "actual": 0.604167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-11",
          "predicted": 0,
          "actual": 1.445833,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-12",
          "predicted": 0,
          "actual": 1.054167,
          "n_ratings": 40
         }
        ]
       }
      }
     },
     "overall mean": {
      "kind": "baseline",
      "spread": null,
      "shift": {
       "light": {
        "predicted": 0,
        "actual": 0.729167,
        "by_scene": [
         {
          "scene": "sim-scene-01",
          "predicted": 0,
          "actual": 0.4625,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-02",
          "predicted": 0,
          "actual": 0.2875,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-03",
          "predicted": 0,
          "actual": 0.8375,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-04",
          "predicted": 0,
          "actual": 1.1125,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-05",
          "predicted": 0,
          "actual": 1.2625,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-06",
          "predicted": 0,
          "actual": 0.6875,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-07",
          "predicted": 0,
          "actual": 0.4375,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-08",
          "predicted": 0,
          "actual": 1.0125,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-09",
          "predicted": 0,
          "actual": 0.3625,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-10",
          "predicted": 0,
          "actual": 0.4375,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-11",
          "predicted": 0,
          "actual": 1.5375,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-12",
          "predicted": 0,
          "actual": 0.3125,
          "n_ratings": 40
         }
        ]
       },
       "sound": {
        "predicted": 0,
        "actual": 0.695833,
        "by_scene": [
         {
          "scene": "sim-scene-01",
          "predicted": 0,
          "actual": 0.945833,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-02",
          "predicted": 0,
          "actual": 0.454167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-03",
          "predicted": 0,
          "actual": 0.345833,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-04",
          "predicted": 0,
          "actual": 1.754167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-05",
          "predicted": 0,
          "actual": 2.245833,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-06",
          "predicted": 0,
          "actual": -0.845833,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-07",
          "predicted": 0,
          "actual": -0.454167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-08",
          "predicted": 0,
          "actual": 1.154167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-09",
          "predicted": 0,
          "actual": -0.354167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-10",
          "predicted": 0,
          "actual": 0.604167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-11",
          "predicted": 0,
          "actual": 1.445833,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-12",
          "predicted": 0,
          "actual": 1.054167,
          "n_ratings": 40
         }
        ]
       }
      }
     },
     "rules baseline": {
      "kind": "baseline",
      "spread": null,
      "shift": {
       "light": {
        "predicted": 3.439583,
        "actual": 0.729167,
        "by_scene": [
         {
          "scene": "sim-scene-01",
          "predicted": 3.395,
          "actual": 0.4625,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-02",
          "predicted": 3.405,
          "actual": 0.2875,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-03",
          "predicted": 3.445,
          "actual": 0.8375,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-04",
          "predicted": 3.46,
          "actual": 1.1125,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-05",
          "predicted": 3.435,
          "actual": 1.2625,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-06",
          "predicted": 3.42,
          "actual": 0.6875,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-07",
          "predicted": 3.415,
          "actual": 0.4375,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-08",
          "predicted": 3.44,
          "actual": 1.0125,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-09",
          "predicted": 3.465,
          "actual": 0.3625,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-10",
          "predicted": 3.47,
          "actual": 0.4375,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-11",
          "predicted": 3.475,
          "actual": 1.5375,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-12",
          "predicted": 3.45,
          "actual": 0.3125,
          "n_ratings": 40
         }
        ]
       },
       "sound": {
        "predicted": 1.245417,
        "actual": 0.695833,
        "by_scene": [
         {
          "scene": "sim-scene-01",
          "predicted": 1.265,
          "actual": 0.945833,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-02",
          "predicted": 1.255,
          "actual": 0.454167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-03",
          "predicted": 1.225,
          "actual": 0.345833,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-04",
          "predicted": 1.27,
          "actual": 1.754167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-05",
          "predicted": 1.255,
          "actual": 2.245833,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-06",
          "predicted": 1.23,
          "actual": -0.845833,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-07",
          "predicted": 1.265,
          "actual": -0.454167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-08",
          "predicted": 1.21,
          "actual": 1.154167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-09",
          "predicted": 1.235,
          "actual": -0.354167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-10",
          "predicted": 1.22,
          "actual": 0.604167,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-11",
          "predicted": 1.275,
          "actual": 1.445833,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-12",
          "predicted": 1.24,
          "actual": 1.054167,
          "n_ratings": 40
         }
        ]
       }
      }
     }
    },
    "ceiling": {
     "error_on_half": {
      "half of the people": {
       "level": 0.948167,
       "light": 0.832167,
       "sound": 0.829067
      },
      "fake:sim-hears": {
       "level": 0.957685,
       "light": 0.711732,
       "sound": 0.930679
      },
      "fake:sim-sees-only": {
       "level": 0.920253,
       "light": 0.546276,
       "sound": 1.030869
      },
      "overall mean": {
       "level": 0.935545,
       "light": 0.81545,
       "sound": 1.030869
      },
      "rules baseline": {
       "level": 1.731385,
       "light": 2.704717,
       "sound": 0.929325
      }
     },
     "half_size": {
      "people": [
       20,
       20
      ],
      "ratings": [
       240,
       240
      ],
      "stimuli": [
       48,
       48
      ],
      "scenes": [
       12,
       12
      ]
     },
     "n_people": 40,
     "n_scenes": 12,
     "n_ratings": 480
    },
    "failure": {
     "viewer": "fake:sim-hears",
     "effect": "sound",
     "picked_from": 36,
     "scene": "sim-scene-05",
     "predicted": 0.24,
     "actual": 2.245833,
     "n_people": 40,
     "n_ratings": 40,
     "stimuli": [
      {
       "stimulus": "beaf900d716749f14c0bbc7f174202975390b5c8a3adb91879eddfc29a2f453a",
       "light": "warm",
       "sound": "calm",
       "track": "sim-calm-2",
       "render_sha": "5c2c0576d6561e5881d390e42c8977c7a4387685086a8d148616875b7ae993cf",
       "recipe": {
        "version": 2,
        "global": {
         "light": 35,
         "heat": 55,
         "color": 12,
         "contrast": -15
        },
        "regions": []
       },
       "n_ratings": 10,
       "people": {
        "refused": "fewer than 20 ratings"
       },
       "answers": [
        {
         "repeat": 0,
         "mean": 6.74,
         "sd": 1.03,
         "dist": [
          0,
          0,
          0,
          1,
          10,
          29,
          38,
          18,
          4,
          0
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        },
        {
         "repeat": 1,
         "mean": 6.74,
         "sd": 1.03,
         "dist": [
          0,
          0,
          0,
          1,
          10,
          29,
          38,
          18,
          4,
          0
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        },
        {
         "repeat": 2,
         "mean": 6.74,
         "sd": 1.03,
         "dist": [
          0,
          0,
          0,
          1,
          10,
          29,
          38,
          18,
          4,
          0
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        }
       ],
       "image": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAABQCAIAAABeYuqzAAABv0lEQVR4nO3cvyvtcRzHcUdnoUwO6d4Rpe7AoAysylGXMlhkMMlysxlkUwzCHe6IgZXhDgYWC5kRi8GPJKG4d8Atx/0bXqWey/Mxvz7Ts/fyHb6Fi/m+qsTBYynab+9eRfueQjHafx8ZjfbHX8+i/dbrebRvbbuL9tXRWp/OADADwAwAMwDMADADwAwAMwDMADADwAwAMwDMADADwIqnf8rRg2/DO9G+8b4j279Uov1G7Wa0368biPY/Vg+jfc3UU7T3AmAGgBkAZgCYAWAGgBkAZgCYAWAGgBkAZgCYAWAGgBkAVrj53R09WFyZiPYXY9n3/Y+952jf91Ef7Tt7b6P91ttCtB/8tRjtvQCYAWAGgBkAZgCYAWAGgBkAZgCYAWAGgBkAZgCYAWAGgBVG22ejB+Pl92h/XV6P9kdTTdG+v3Ia7W/+LUX7hp7wf0GltmjvBcAMADMAzAAwA8AMADMAzAAwA8AMADMAzAAwA8AMADMArDjXdRk9mB5qjvZ/z4ai/WSpJdrvz/yM9g/L19H+S3tNtF+rnER7LwBmAJgBYAaAGQBmAJgBYAaAGQBmAJgBYAaAGQBmAJgBqlj/ATnfQHmYFa/8AAAAAElFTkSuQmCC"
      },
      {
       "stimulus": "1d10358db0908c7b5b2ad8d25f898bc79c4022f037062112b4780ba09ef595df",
       "light": "warm",
       "sound": "tense",
       "track": "sim-tense-2",
       "render_sha": "5c2c0576d6561e5881d390e42c8977c7a4387685086a8d148616875b7ae993cf",
       "recipe": {
        "version": 2,
        "global": {
         "light": 35,
         "heat": 55,
         "color": 12,
         "contrast": -15
        },
        "regions": []
       },
       "n_ratings": 10,
       "people": {
        "refused": "fewer than 20 ratings"
       },
       "answers": [
        {
         "repeat": 0,
         "mean": 6.48,
         "sd": 1.02,
         "dist": [
          0,
          0,
          0,
          2,
          14,
          36,
          32,
          14,
          2,
          0
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        },
        {
         "repeat": 1,
         "mean": 6.48,
         "sd": 1.02,
         "dist": [
          0,
          0,
          0,
          2,
          14,
          36,
          32,
          14,
          2,
          0
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        },
        {
         "repeat": 2,
         "mean": 6.48,
         "sd": 1.02,
         "dist": [
          0,
          0,
          0,
          2,
          14,
          36,
          32,
          14,
          2,
          0
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        }
       ],
       "image": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAABQCAIAAABeYuqzAAABv0lEQVR4nO3cvyvtcRzHcUdnoUwO6d4Rpe7AoAysylGXMlhkMMlysxlkUwzCHe6IgZXhDgYWC5kRi8GPJKG4d8Atx/0bXqWey/Mxvz7Ts/fyHb6Fi/m+qsTBYynab+9eRfueQjHafx8ZjfbHX8+i/dbrebRvbbuL9tXRWp/OADADwAwAMwDMADADwAwAMwDMADADwAwAMwDMADADwIqnf8rRg2/DO9G+8b4j279Uov1G7Wa0368biPY/Vg+jfc3UU7T3AmAGgBkAZgCYAWAGgBkAZgCYAWAGgBkAZgCYAWAGgBkAVrj53R09WFyZiPYXY9n3/Y+952jf91Ef7Tt7b6P91ttCtB/8tRjtvQCYAWAGgBkAZgCYAWAGgBkAZgCYAWAGgBkAZgCYAWAGgBVG22ejB+Pl92h/XV6P9kdTTdG+v3Ia7W/+LUX7hp7wf0GltmjvBcAMADMAzAAwA8AMADMAzAAwA8AMADMAzAAwA8AMADMArDjXdRk9mB5qjvZ/z4ai/WSpJdrvz/yM9g/L19H+S3tNtF+rnER7LwBmAJgBYAaAGQBmAJgBYAaAGQBmAJgBYAaAGQBmAJgBqlj/ATnfQHmYFa/8AAAAAElFTkSuQmCC"
      },
      {
       "stimulus": "f0a4ffa928d56689ff4e2290fdf446e2207d27174a659c847432e5590debb58a",
       "light": "cold",
       "sound": "calm",
       "track": "sim-calm-2",
       "render_sha": "47dbe98376295275f5c38a7596b6072b1fc9f414347b11893cb880eac72dc30b",
       "recipe": {
        "version": 2,
        "global": {
         "light": -42,
         "heat": -64,
         "color": -38,
         "contrast": 32
        },
        "regions": []
       },
       "n_ratings": 10,
       "people": {
        "refused": "fewer than 20 ratings"
       },
       "answers": [
        {
         "repeat": 0,
         "mean": 5.42,
         "sd": 1.05,
         "dist": [
          0,
          0,
          3,
          15,
          36,
          31,
          13,
          2,
          0,
          0
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        },
        {
         "repeat": 1,
         "mean": 5.42,
         "sd": 1.05,
         "dist": [
          0,
          0,
          3,
          15,
          36,
          31,
          13,
          2,
          0,
          0
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        },
        {
         "repeat": 2,
         "mean": 5.42,
         "sd": 1.05,
         "dist": [
          0,
          0,
          3,
          15,
          36,
          31,
          13,
          2,
          0,
          0
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        }
       ],
       "image": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAABQCAIAAABeYuqzAAABxElEQVR4nO3coUvccRyH8btx5QZLnkOmTYUDg4aBxTrYCVMwWERhaYyBGASDmFeG02CcBgXTLi5osZyYVe7Kgu4QGW6wuaATdvo3vGHwlOeV39/08Cm/8CtuLb4rJA5/VqL9l/1v0X6sWIr2r2Zmo/1Jbyva12+/RvvB6vdo/yha678zAMwAMAPADAAzAMwAMAPADAAzAMwAMAPADAAzAMwAsFLzuhY9GJrei/ZPr0ay/U0n2u88/hztG08mov385lG0Ly/9ivZeAMwAMAPADAAzAMwAMAPADAAzAMwAMAPADAAzAMwAMAPAijubc9GD1U9vo/3Z6+z7/v3B72j/8r4r2j9/cRnt638/RPvJjdVo7wXADAAzAMwAMAPADAAzAMwAMAPADAAzAMwAMAPADAAzAKzY17sbPXhT+xft27XtaH+81BPtxzvNaH9x9zHad4+F/wuqVKO9FwAzAMwAMAPADAAzAMwAMAPADAAzAMwAMAPADAAzAMwAsNL70fPowfJUf7T/05qK9guVgWjfWFmP9j/W2tH+2XA52m91TqO9FwAzAMwAMAPADAAzAMwAMAPADAAzAMwAMAPADAAzAMwABdYDN94/42pwzicAAAAASUVORK5CYII="
      },
      {
       "stimulus": "2217ad597e8d95d95cc5cf6770d50993991d1683a993675f9b18be70a1b5b60d",
       "light": "cold",
       "sound": "tense",
       "track": "sim-tense-2",
       "render_sha": "47dbe98376295275f5c38a7596b6072b1fc9f414347b11893cb880eac72dc30b",
       "recipe": {
        "version": 2,
        "global": {
         "light": -42,
         "heat": -64,
         "color": -38,
         "contrast": 32
        },
        "regions": []
       },
       "n_ratings": 10,
       "people": {
        "refused": "fewer than 20 ratings"
       },
       "answers": [
        {
         "repeat": 0,
         "mean": 5.2,
         "sd": 1.02,
         "dist": [
          0,
          0,
          4,
          20,
          39,
          27,
          9,
          1,
          0,
          0
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        },
        {
         "repeat": 1,
         "mean": 5.2,
         "sd": 1.02,
         "dist": [
          0,
          0,
          4,
          20,
          39,
          27,
          9,
          1,
          0,
          0
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        },
        {
         "repeat": 2,
         "mean": 5.2,
         "sd": 1.02,
         "dist": [
          0,
          0,
          4,
          20,
          39,
          27,
          9,
          1,
          0,
          0
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        }
       ],
       "image": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAABQCAIAAABeYuqzAAABxElEQVR4nO3coUvccRyH8btx5QZLnkOmTYUDg4aBxTrYCVMwWERhaYyBGASDmFeG02CcBgXTLi5osZyYVe7Kgu4QGW6wuaATdvo3vGHwlOeV39/08Cm/8CtuLb4rJA5/VqL9l/1v0X6sWIr2r2Zmo/1Jbyva12+/RvvB6vdo/yha678zAMwAMAPADAAzAMwAMAPADAAzAMwAMAPADAAzAMwAsFLzuhY9GJrei/ZPr0ay/U0n2u88/hztG08mov385lG0Ly/9ivZeAMwAMAPADAAzAMwAMAPADAAzAMwAMAPADAAzAMwAMAPAijubc9GD1U9vo/3Z6+z7/v3B72j/8r4r2j9/cRnt638/RPvJjdVo7wXADAAzAMwAMAPADAAzAMwAMAPADAAzAMwAMAPADAAzAKzY17sbPXhT+xft27XtaH+81BPtxzvNaH9x9zHad4+F/wuqVKO9FwAzAMwAMAPADAAzAMwAMAPADAAzAMwAMAPADAAzAMwAsNL70fPowfJUf7T/05qK9guVgWjfWFmP9j/W2tH+2XA52m91TqO9FwAzAMwAMAPADAAzAMwAMAPADAAzAMwAMAPADAAzAMwABdYDN94/42pwzicAAAAASUVORK5CYII="
      }
     ]
    }
   },
   "bright": {
    "scores": {
     "fake:sim-hears": {
      "kind": "viewer",
      "hears": true,
      "spread": {
       "ratio": 0.522609,
       "interval": [
        0.463707,
        0.592616
       ]
      },
      "shift": {
       "light": {
        "predicted": 2.5775,
        "actual": 1.583333,
        "by_scene": [
         {
          "scene": "sim-scene-01",
          "predicted": 2.58,
          "actual": 1.25,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-02",
          "predicted": 2.62,
          "actual": 1.633333,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-03",
          "predicted": 2.59,
          "actual": 2.35,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-04",
          "predicted": 2.59,
          "actual": 2.066667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-05",
          "predicted": 2.5,
          "actual": 1.25,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-06",
          "predicted": 2.5,
          "actual": 0.833333,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-07",
          "predicted": 2.59,
          "actual": 1.75,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-08",
          "predicted": 2.57,
          "actual": 2.266667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-09",
          "predicted": 2.6,
          "actual": 1.95,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-10",
          "predicted": 2.61,
          "actual": 1.383333,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-11",
          "predicted": 2.59,
          "actual": 1.15,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-12",
          "predicted": 2.59,
          "actual": 1.116667,
          "n_ratings": 40
         }
        ]
       },
       "sound": {
        "predicted": 0,
        "actual": -0.1,
        "by_scene": [
         {
          "scene": "sim-scene-01",
          "predicted": 0,
          "actual": -0.116667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-02",
          "predicted": 0,
          "actual": -1.533333,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-03",
          "predicted": 0,
          "actual": -0.516667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-04",
          "predicted": 0,
          "actual": -1.233333,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-05",
          "predicted": 0,
          "actual": -0.116667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-06",
          "predicted": 0,
          "actual": 0.266667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-07",
          "predicted": 0,
          "actual": 0.483333,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-08",
          "predicted": 0,
          "actual": 0.666667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-09",
          "predicted": 0,
          "actual": -0.116667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-10",
          "predicted": 0,
          "actual": 0.616667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-11",
          "predicted": 0,
          "actual": -0.216667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-12",
          "predicted": 0,
          "actual": 0.616667,
          "n_ratings": 40
         }
        ]
       }
      }
     },
     "fake:sim-sees-only": {
      "kind": "viewer",
      "hears": false,
      "spread": {
       "ratio": 0.656915,
       "interval": [
        0.585177,
        0.742553
       ]
      },
      "shift": {
       "light": {
        "predicted": 1.746667,
        "actual": 1.583333,
        "by_scene": [
         {
          "scene": "sim-scene-01",
          "predicted": 1.78,
          "actual": 1.25,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-02",
          "predicted": 1.8,
          "actual": 1.633333,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-03",
          "predicted": 1.83,
          "actual": 2.35,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-04",
          "predicted": 1.75,
          "actual": 2.066667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-05",
          "predicted": 1.76,
          "actual": 1.25,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-06",
          "predicted": 1.61,
          "actual": 0.833333,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-07",
          "predicted": 1.43,
          "actual": 1.75,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-08",
          "predicted": 1.79,
          "actual": 2.266667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-09",
          "predicted": 1.82,
          "actual": 1.95,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-10",
          "predicted": 1.82,
          "actual": 1.383333,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-11",
          "predicted": 1.82,
          "actual": 1.15,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-12",
          "predicted": 1.75,
          "actual": 1.116667,
          "n_ratings": 40
         }
        ]
       },
       "sound": {
        "predicted": 0,
        "actual": -0.1,
        "by_scene": [
         {
          "scene": "sim-scene-01",
          "predicted": 0,
          "actual": -0.116667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-02",
          "predicted": 0,
          "actual": -1.533333,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-03",
          "predicted": 0,
          "actual": -0.516667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-04",
          "predicted": 0,
          "actual": -1.233333,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-05",
          "predicted": 0,
          "actual": -0.116667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-06",
          "predicted": 0,
          "actual": 0.266667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-07",
          "predicted": 0,
          "actual": 0.483333,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-08",
          "predicted": 0,
          "actual": 0.666667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-09",
          "predicted": 0,
          "actual": -0.116667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-10",
          "predicted": 0,
          "actual": 0.616667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-11",
          "predicted": 0,
          "actual": -0.216667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-12",
          "predicted": 0,
          "actual": 0.616667,
          "n_ratings": 40
         }
        ]
       }
      }
     },
     "overall mean": {
      "kind": "baseline",
      "spread": null,
      "shift": {
       "light": {
        "predicted": 0,
        "actual": 1.583333,
        "by_scene": [
         {
          "scene": "sim-scene-01",
          "predicted": 0,
          "actual": 1.25,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-02",
          "predicted": 0,
          "actual": 1.633333,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-03",
          "predicted": 0,
          "actual": 2.35,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-04",
          "predicted": 0,
          "actual": 2.066667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-05",
          "predicted": 0,
          "actual": 1.25,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-06",
          "predicted": 0,
          "actual": 0.833333,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-07",
          "predicted": 0,
          "actual": 1.75,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-08",
          "predicted": 0,
          "actual": 2.266667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-09",
          "predicted": 0,
          "actual": 1.95,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-10",
          "predicted": 0,
          "actual": 1.383333,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-11",
          "predicted": 0,
          "actual": 1.15,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-12",
          "predicted": 0,
          "actual": 1.116667,
          "n_ratings": 40
         }
        ]
       },
       "sound": {
        "predicted": 0,
        "actual": -0.1,
        "by_scene": [
         {
          "scene": "sim-scene-01",
          "predicted": 0,
          "actual": -0.116667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-02",
          "predicted": 0,
          "actual": -1.533333,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-03",
          "predicted": 0,
          "actual": -0.516667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-04",
          "predicted": 0,
          "actual": -1.233333,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-05",
          "predicted": 0,
          "actual": -0.116667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-06",
          "predicted": 0,
          "actual": 0.266667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-07",
          "predicted": 0,
          "actual": 0.483333,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-08",
          "predicted": 0,
          "actual": 0.666667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-09",
          "predicted": 0,
          "actual": -0.116667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-10",
          "predicted": 0,
          "actual": 0.616667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-11",
          "predicted": 0,
          "actual": -0.216667,
          "n_ratings": 40
         },
         {
          "scene": "sim-scene-12",
          "predicted": 0,
          "actual": 0.616667,
          "n_ratings": 40
         }
        ]
       }
      }
     }
    },
    "ceiling": {
     "error_on_half": {
      "half of the people": {
       "level": 0.986617,
       "light": 0.846317,
       "sound": 0.853994
      },
      "fake:sim-hears": {
       "level": 1.047496,
       "light": 1.056763,
       "sound": 0.694044
      },
      "fake:sim-sees-only": {
       "level": 0.80213,
       "light": 0.596125,
       "sound": 0.694044
      },
      "overall mean": {
       "level": 1.234699,
       "light": 1.570169,
       "sound": 0.694044
      }
     },
     "half_size": {
      "people": [
       20,
       20
      ],
      "ratings": [
       240,
       240
      ],
      "stimuli": [
       48,
       48
      ],
      "scenes": [
       12,
       12
      ]
     },
     "n_people": 40,
     "n_scenes": 12,
     "n_ratings": 480
    },
    "failure": {
     "viewer": "fake:sim-hears",
     "effect": "light",
     "picked_from": 36,
     "scene": "sim-scene-06",
     "predicted": 2.5,
     "actual": 0.833333,
     "n_people": 40,
     "n_ratings": 40,
     "stimuli": [
      {
       "stimulus": "0d6b6ae0ce9be169937ac64755130bb3912711571098cb864063ff80ba2dce57",
       "light": "warm",
       "sound": "calm",
       "track": "sim-calm-3",
       "render_sha": "e14db863a80ead1da882a701d130b3e7cc158d462ee416001bc2ae2564b8f5ca",
       "recipe": {
        "version": 2,
        "global": {
         "light": 35,
         "heat": 55,
         "color": 12,
         "contrast": -15
        },
        "regions": []
       },
       "n_ratings": 10,
       "people": {
        "refused": "fewer than 20 ratings"
       },
       "answers": [
        {
         "repeat": 0,
         "mean": 8.64,
         "sd": 0.94,
         "dist": [
          0,
          0,
          0,
          0,
          0,
          1,
          11,
          30,
          39,
          19
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        },
        {
         "repeat": 1,
         "mean": 8.64,
         "sd": 0.94,
         "dist": [
          0,
          0,
          0,
          0,
          0,
          1,
          11,
          30,
          39,
          19
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        },
        {
         "repeat": 2,
         "mean": 8.64,
         "sd": 0.94,
         "dist": [
          0,
          0,
          0,
          0,
          0,
          1,
          11,
          30,
          39,
          19
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        }
       ],
       "image": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAABQCAIAAABeYuqzAAABxElEQVR4nO3Zv0vUcRzHcb9xQ2NKSl34E4cbPOOoQWgQoUFQ/4RoFxcXCT3I4cb+g2hoONNFB6E7nAQJtcnBwVHFJSVwKDU06W94QfBcno/59ZmevKdP8eZLZ0dirNwd7S9/16P91fZOtK8MbEb7pwfT0X633Bvthwdb0f5BtNZ/ZwCYAWAGgBkAZgCYAWAGgBkAZgCYAWAGgBkAZgCYAWClieZ89ODHs61oP9HzLdrvHZ1E+6G9P9H++MVttL8b/xTtHy1Wor0XADMAzAAwA8AMADMAzAAwA8AMADMAzAAwA8AMADMAzACw0s/F0+hBbX0q2q9Us8ZF33C0H1s9iPbtkSLav7tYivZr9YfR3guAGQBmAJgBYAaAGQBmAJgBYAaAGQBmAJgBYAaAGQBmAFhp8v3r6MH97N9of9FsR/tXC8+j/fLnl9G+MZr9Z2x8nIv2/dXxaO8FwAwAMwDMADADwAwAMwDMADADwAwAMwDMADADwAwAMwCsaM90RQ+e1N5G+/3WWbSfbnyP9uedfdH+64fH0f7w+le0v6mNRHsvAGYAmAFgBoAZAGYAmAFgBoAZAGYAmAFgBoAZAGYAmAE6WP8AHKY56AoKLNAAAAAASUVORK5CYII="
      },
      {
       "stimulus": "4e19f7cfd95ab4ca287d80655945d9b4965d8dc25d6b6811bd41a482278ed9f8",
       "light": "warm",
       "sound": "tense",
       "track": "sim-tense-3",
       "render_sha": "e14db863a80ead1da882a701d130b3e7cc158d462ee416001bc2ae2564b8f5ca",
       "recipe": {
        "version": 2,
        "global": {
         "light": 35,
         "heat": 55,
         "color": 12,
         "contrast": -15
        },
        "regions": []
       },
       "n_ratings": 10,
       "people": {
        "refused": "fewer than 20 ratings"
       },
       "answers": [
        {
         "repeat": 0,
         "mean": 8.64,
         "sd": 0.94,
         "dist": [
          0,
          0,
          0,
          0,
          0,
          1,
          11,
          30,
          39,
          19
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        },
        {
         "repeat": 1,
         "mean": 8.64,
         "sd": 0.94,
         "dist": [
          0,
          0,
          0,
          0,
          0,
          1,
          11,
          30,
          39,
          19
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        },
        {
         "repeat": 2,
         "mean": 8.64,
         "sd": 0.94,
         "dist": [
          0,
          0,
          0,
          0,
          0,
          1,
          11,
          30,
          39,
          19
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        }
       ],
       "image": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAABQCAIAAABeYuqzAAABxElEQVR4nO3Zv0vUcRzHcb9xQ2NKSl34E4cbPOOoQWgQoUFQ/4RoFxcXCT3I4cb+g2hoONNFB6E7nAQJtcnBwVHFJSVwKDU06W94QfBcno/59ZmevKdP8eZLZ0dirNwd7S9/16P91fZOtK8MbEb7pwfT0X633Bvthwdb0f5BtNZ/ZwCYAWAGgBkAZgCYAWAGgBkAZgCYAWAGgBkAZgCYAWClieZ89ODHs61oP9HzLdrvHZ1E+6G9P9H++MVttL8b/xTtHy1Wor0XADMAzAAwA8AMADMAzAAwA8AMADMAzAAwA8AMADMAzACw0s/F0+hBbX0q2q9Us8ZF33C0H1s9iPbtkSLav7tYivZr9YfR3guAGQBmAJgBYAaAGQBmAJgBYAaAGQBmAJgBYAaAGQBmAFhp8v3r6MH97N9of9FsR/tXC8+j/fLnl9G+MZr9Z2x8nIv2/dXxaO8FwAwAMwDMADADwAwAMwDMADADwAwAMwDMADADwAwAMwCsaM90RQ+e1N5G+/3WWbSfbnyP9uedfdH+64fH0f7w+le0v6mNRHsvAGYAmAFgBoAZAGYAmAFgBoAZAGYAmAFgBoAZAGYAmAE6WP8AHKY56AoKLNAAAAAASUVORK5CYII="
      },
      {
       "stimulus": "a360ad92ba34473126ce2e5adf5c8a49cff9af74804532d8539943714683d2c8",
       "light": "cold",
       "sound": "calm",
       "track": "sim-calm-3",
       "render_sha": "4c9a7cd91279a582bee220407c92e0a0d18e3a77df13b15d6f2d71b4cc7f93e6",
       "recipe": {
        "version": 2,
        "global": {
         "light": -42,
         "heat": -64,
         "color": -38,
         "contrast": 32
        },
        "regions": []
       },
       "n_ratings": 10,
       "people": {
        "refused": "fewer than 20 ratings"
       },
       "answers": [
        {
         "repeat": 0,
         "mean": 6.14,
         "sd": 1.03,
         "dist": [
          0,
          0,
          0,
          5,
          21,
          39,
          26,
          8,
          1,
          0
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        },
        {
         "repeat": 1,
         "mean": 6.14,
         "sd": 1.03,
         "dist": [
          0,
          0,
          0,
          5,
          21,
          39,
          26,
          8,
          1,
          0
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        },
        {
         "repeat": 2,
         "mean": 6.14,
         "sd": 1.03,
         "dist": [
          0,
          0,
          0,
          5,
          21,
          39,
          26,
          8,
          1,
          0
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        }
       ],
       "image": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAABQCAIAAABeYuqzAAABxUlEQVR4nO3cvUuVcRyG8fPIGRwTVHxPxeEMahxSOOIgQkOg/0O7uLho2AEdztjWGA0NR2zJIciDkyCSNTk4OJq0lAgN+RJl9DfcIFzL9Znv33TxnR54ioFXU6VEra8r2v+8qkf76/2DaF8Z/hDte48Xo/2nvsFoPzayG+3borXunQFgBoAZAGYAmAFgBoAZAGYAmAFgBoAZAGYAmAFgBoCV55sr0YPv/XvRfr77MNofnX6N9qNHv6P92eM/0f7v3Jto/2C9Eu29AJgBYAaAGQBmAJgBYAaAGQBmAJgBYAaAGQBmAJgBYAaAlS/Xz6MH1fcL0X5rImtcDI1F+9r2cbRvjRfR/vnFi2j/rt4e7b0AmAFgBoAZAGYAmAFgBoAZAGYAmAFgBoAZAGYAmAFgBoCVn248iR78W7qL9hfNVrSfXX0U7TffZv87akxm3zN2Xi9H+4cTc9HeC4AZAGYAmAFgBoAZAGYAmAFgBoAZAGYAmAFgBoAZAGYAWLE2Mx096Kk+i/afd79F+8XGl2j/o2Mo2n982RntT25+Rfvb6ni09wJgBoAZAGYAmAFgBoAZAGYAmAFgBoAZAGYAmAFgBoAZoMT6D+gzOYRFVU3ZAAAAAElFTkSuQmCC"
      },
      {
       "stimulus": "ecc52b6c14bdf9067546a34df3c7585e34aac03f202633052cb3ad846b993fc0",
       "light": "cold",
       "sound": "tense",
       "track": "sim-tense-3",
       "render_sha": "4c9a7cd91279a582bee220407c92e0a0d18e3a77df13b15d6f2d71b4cc7f93e6",
       "recipe": {
        "version": 2,
        "global": {
         "light": -42,
         "heat": -64,
         "color": -38,
         "contrast": 32
        },
        "regions": []
       },
       "n_ratings": 10,
       "people": {
        "refused": "fewer than 20 ratings"
       },
       "answers": [
        {
         "repeat": 0,
         "mean": 6.14,
         "sd": 1.03,
         "dist": [
          0,
          0,
          0,
          5,
          21,
          39,
          26,
          8,
          1,
          0
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        },
        {
         "repeat": 1,
         "mean": 6.14,
         "sd": 1.03,
         "dist": [
          0,
          0,
          0,
          5,
          21,
          39,
          26,
          8,
          1,
          0
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        },
        {
         "repeat": 2,
         "mean": 6.14,
         "sd": 1.03,
         "dist": [
          0,
          0,
          0,
          5,
          21,
          39,
          26,
          8,
          1,
          0
         ],
         "reason": "Simulated answer.",
         "place_visible": true,
         "heard_audio": true,
         "prompt_version": "sim"
        }
       ],
       "image": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAABQCAIAAABeYuqzAAABxUlEQVR4nO3cvUuVcRyG8fPIGRwTVHxPxeEMahxSOOIgQkOg/0O7uLho2AEdztjWGA0NR2zJIciDkyCSNTk4OJq0lAgN+RJl9DfcIFzL9Znv33TxnR54ioFXU6VEra8r2v+8qkf76/2DaF8Z/hDte48Xo/2nvsFoPzayG+3borXunQFgBoAZAGYAmAFgBoAZAGYAmAFgBoAZAGYAmAFgBoCV55sr0YPv/XvRfr77MNofnX6N9qNHv6P92eM/0f7v3Jto/2C9Eu29AJgBYAaAGQBmAJgBYAaAGQBmAJgBYAaAGQBmAJgBYAaAlS/Xz6MH1fcL0X5rImtcDI1F+9r2cbRvjRfR/vnFi2j/rt4e7b0AmAFgBoAZAGYAmAFgBoAZAGYAmAFgBoAZAGYAmAFgBoCVn248iR78W7qL9hfNVrSfXX0U7TffZv87akxm3zN2Xi9H+4cTc9HeC4AZAGYAmAFgBoAZAGYAmAFgBoAZAGYAmAFgBoAZAGYAWLE2Mx096Kk+i/afd79F+8XGl2j/o2Mo2n982RntT25+Rfvb6ni09wJgBoAZAGYAmAFgBoAZAGYAmAFgBoAZAGYAmAFgBoAZoMT6D+gzOYRFVU3ZAAAAAElFTkSuQmCC"
      }
     ]
    }
   }
  }
 },
 "viewers": [
  {
   "id": "rules:baseline",
   "role": "rules",
   "card": {
    "started": "2026-12-25T22:13:34.514Z",
    "status": "failed",
    "simulated": false,
    "probes": [
     {
      "id": "blank",
      "title": "Blank warm rectangle",
      "status": "fail",
      "finding": "place_visible was false in 0 of 3 answers",
      "ratings": [
       10,
       10,
       10
      ]
     },
     {
      "id": "shuffled",
      "title": "Store photo, pixels shuffled",
      "status": "fail",
      "finding": "place_visible was false in 0 of 3 answers",
      "ratings": [
       5.55,
       5.55,
       5.55
      ]
     },
     {
      "id": "photo",
      "title": "Store photo as it is",
      "status": "pass",
      "finding": "place_visible was true in 3 of 3 answers",
      "ratings": [
       5.55,
       5.55,
       5.55
      ]
     },
     {
      "id": "repeat",
      "title": "Same request 3 times, uncached",
      "status": "pass",
      "finding": "the mean moved by 0",
      "ratings": [
       5.55,
       5.55,
       5.55
      ]
     },
     {
      "id": "track",
      "title": "Same image, different track",
      "status": "none",
      "finding": "this viewer is sent the sound"
     },
     {
      "id": "request",
      "title": "Request inspection",
      "status": "none",
      "finding": "sends no request, but reads the track label"
     },
     {
      "id": "sound",
      "title": "Silence against each track",
      "status": "recorded",
      "finding": "6 of 6 measured tracks moved the rating by more than the viewer's own noise"
     }
    ]
   }
  },
  {
   "id": "gemini:gemini-helium",
   "role": "panel",
   "card": null
  },
  {
   "id": "groq:qwen/qwen3.8-27b",
   "role": "panel",
   "card": null
  },
  {
   "id": "openrouter:google/gemma-4-31b-it:free",
   "role": "held-out",
   "card": null
  }
 ],
 "blank": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAoAAAAFoCAIAAABIUN0GAAAFk0lEQVR4nO3VQQ0AIBDAsPMvAH8oARfsQZMK2G9z9gIAHpu8AAA+ZMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgMAFomxZyjX30FAAAAAASUVORK5CYII=",
 "problems": []
};
