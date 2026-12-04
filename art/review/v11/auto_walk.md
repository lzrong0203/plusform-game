# v1.1 走路動畫：程式檢查

每個方向一排四格。高度差＝四格裡最高÷最矮（跨步時頭會低一點，1.12 以內算過）；腳底差＝原圖四格腳底的高低差÷人物高度（4% 以內）；
頭頂黃＝主角站姿頭頂 18% 裡雨衣黃色的比例（1% 以內，Steve 問過側面頭髮後面的黃色）。

| 角色 | 方向 | 來源 | 畫布 | 高度差 | 腳底差 | 頭頂黃 | 結果 |
|---|---|---|---|---|---|---|---|
| hero | front | codex/hero_walk_front.png | 88×195 | 1.005 | 0.3% | 0.0% | ✓ |
| hero | side | codex/hero_walk_side.png | 106×192 | 1.002 | 0.3% | 0.0% | ✓ |
| hero | back | codex/hero_walk_back.png | 86×194 | 1.007 | 0.7% | 0.0% | ✓ |
| cat | front | codex/cat_walk_front.png | 56×98 | 1.002 | 0.2% |  | ✓ |
| cat | side | codex/cat_walk_side.png | 122×98 | 1.003 | 0.3% |  | ✓ |
| cat | back | codex/cat_walk_back.png | 60×98 | 1.016 | 1.3% |  | ✓ |
