# v1.1 第二天的颱風準備：程式檢查（tools/storm_props.py check）

框外色差：允許改的範圍外面，跟地圖原圖的 ΔE（中位數、九成）。生圖整張重畫或偏色時會變大。
有變的面積：允許範圍裡色差 > 10 的比例（佔整張裁切圖）。貼回地圖的是整個允許範圍，邊緣羽化 8 像素。

| 東西 | 候選 | 框外色差（中位數／九成） | 有變的面積 | 過 |
|---|---|---|---|---|
| window | gemini/storm_window_1.png | 2.2／3.6 | 8.3% | ✓ |
| window | gemini/storm_window_2.png | 2.1／3.7 | 7.8% | ✓ |
| window | codex/storm_window.png | 1.8／3.1 | 7.6% | ✓ |
| bench_l | gemini/storm_bench_l_1.png | 1.6／3.2 | 0.3% | ✓ |
| bench_l | gemini/storm_bench_l_2.png | 1.8／3.2 | 0.7% | ✓ |
| bench_l | codex/storm_bench_l.png | 1.9／2.8 | 0.4% | ✓ |
| bench_r | gemini/storm_bench_r_1.png | 1.7／3.2 | 0.7% | ✓ |
| bench_r | gemini/storm_bench_r_2.png | 1.9／3.4 | 0.8% | ✓ |
| bench_r | codex/storm_bench_r.png | 2.1／3.3 | 1.0% | ✓ |
| post | gemini/storm_post_1.png | 1.9／2.9 | 1.2% | ✓ |
| post | gemini/storm_post_2.png | 1.3／2.4 | 0.8% | ✓ |
| post | codex/storm_post.png | 2.6／3.8 | 0.4% | ✓ |
