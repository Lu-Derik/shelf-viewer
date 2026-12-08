# 金属置物架 3D 查看器

参考 gddmc.com 图库中的 “3-tier storage rack”（kitchen-165）建模：
后方全高倒 U 形圆管 + 前立柱顶部圆弧折向后方 + 三层钢丝篮。
网站未公布尺寸，模型尺寸为按图估算（约 W360 × D300 × H1000 mm，Ø19 管，Ø4.8 丝）。

## 运行

```bash
npm install
npm run dev        # 开发
npm run build      # 产物在 dist/
```

## 功能

- 鼠标拖动 / 缩放 / 平移；6 个预设视角（相机平滑飞行过渡）
- 水平角、俯仰角、距离、焦距滑块精确设定角度
- 表面处理切换：石墨灰、哑光黑、暖白、镀铬、拉丝不锈钢、香槟金
- 组装动画、自动旋转
- 按当前角度导出 PNG（1×/2×/4×，可选透明背景）
- 视角链接：`#az=35&el=18&d=2.6&fov=35&finish=graphite`，加 `&anim=0` 跳过开场动画

## 修改模型（Blender）

模型由 `blender/build_shelf.py` 参数化生成（顶部的 W/D/H、层高、丝间距等）：

```bash
blender -b -P blender/build_shelf.py                    # 输出 public/models/shelf.glb
blender -b -P blender/build_shelf.py -- --preview out.png  # 同时出一张 Cycles 预览图
```

本机便携版 Blender：`~/.local/opt/blender-4.2.5-linux-x64/blender`

GLB 内对象命名：`Frame`、`Feet`、`Basket_1..3`；材质 `PowderCoat` 会在前端被替换为可切换的 PBR 材质。
