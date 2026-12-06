# 简陪练

纯静态网页吉他 & 尤克里里基础和弦转换陪练与交互指板探索工具（零后端、无构建，支持微信内置浏览器点开即用）。原始设计说明见 [SPEC.md](SPEC.md)。

## 核心功能

- **极简练琴主屏**：双卡并排（当前和弦 + 下一拍预告）、精确矢量 SVG 和弦图（严格区分吉他 6 弦 / 尤克里里 4 弦、横按连贯色条、起始品位标注、保留指绿色光环、末拍橙/金发光预告边框）。
- **Gemini 四色霓虹节拍灯 & 多拍号**：支持 `4/4`、`3/4`、`2/4`、`6/8` 四种弹唱常用拍号，纯灯光无文字干扰，自动联动节拍灯数量、强弱拍重音与每小节末拍换弦预告。
- **双模音频引擎 + 中英文人声**：
  - 节拍音支持 **节拍器 / 中文人声（一～六）/ 英文人声（One～Six）/ 静音**，`AudioContext.currentTime` 前瞻调度零飘拍，兼容 iOS 微信音频解锁。
  - 和弦示范扫弦支持 **1次/小节 / 2次/小节 / 每拍1次 / 关闭**。
  - 真实 mp3 采样优先，缺失（404）时自动降级为 Web Audio 尼龙弦合成拨弦音。
- **扩充和弦库 & 交互「和弦探索」**：
  - 内置吉他 35 个、尤克里里 32 个常用和弦（基础开放 / 横按 / 七和弦 / 色彩挂留）。
  - 点击指板任意品格或空弦实时发声并自动识别和弦名称与组成音；支持 **指法 / 音名 / 级数** 三态透视切换（根音高亮）、1fr～8fr 把位调节、收藏至「自定义」和弦库，以及独立新建练习关卡。
- **双主题切换**：右上角一键切换 **白蓝日间 / 黑金夜间** 主题。
- **老师作业派发台与权限隔离**：支持载入官方关卡/我的关卡、编排序列、设定拍号/扫弦/默认节拍音/速度/叮嘱、一键生成带参数的陪练链接；支持锁定模式（`lock=1`）。

## URL 作业传参

```text
?inst=guitar&chords=C,Am,F_barre,G&sig=4/4&strum=1&beat=zh&bpm=60&autoUp=1&lock=1&note=%E6%8D%A2F%E6%97%B6%E9%A3%9F%E6%8C%87%E5%88%AB%E6%9D%BE
```

- `inst`：`guitar` | `ukulele`
- `chords`：逗号分隔的和弦 ID（也支持交互指板生成的 `~` 开头自定义指法编码，如 `~x32000`）
- `sig`：`4/4` | `3/4` | `2/4` | `6/8`
- `strum`：`1`（1次/小节）| `2`（2次/小节）| `beat`（每拍1次）| `off`（关闭）
- `beat`：`click`（节拍器）| `zh`（中文人声）| `en`（英文人声）| `mute`（静音）
- `bpm`：基准速度整数（`40`–`140`）
- `autoUp`：`1`（每 4 轮自动 +5 BPM）| `0`
- `lock`：`1`（锁定本次作业）| `0`（开放模式）
- `note`：URL 编码后的老师叮嘱短句（最多 40 字）

## 本地预览与部署

### 本地启动预览

```bash
cd jianpeilian
python3 -m http.server 8080
# 浏览器打开 http://localhost:8080/
```

### 部署至 GitHub Pages

1. 进入仓库 **Settings → Pages**
2. **Source** 选择 **Deploy from a branch**
3. **Branch** 选择 `main`，目录选择 `/ (root)`，保存后即可通过 `https://<用户名>.github.io/jianpeilian/` 访问（全站均使用相对路径，支持子路径部署）。

### 部署至 Cloudflare Pages

- 连接本仓库，**Build command** 留空，**Build output directory** 填 `/`（或 `.`）。

## 真实音源目录

将 mp3 放入 `audio/` 对应目录即可生效，无需改代码；缺失文件会自动回退为 Web Audio 合成音：

- `audio/click/accent.mp3`、`audio/click/normal.mp3`
- `audio/voice/zh/1.mp3` ~ `6.mp3`（已预置中文人声）
- `audio/voice/en/1.mp3` ~ `6.mp3`（已预置英文人声）
- `audio/guitar/{和弦ID}.mp3`：
  - 基础开放：`C`, `Am`, `G`, `Em`, `D`, `Dm`, `A`, `E`
  - 横按：`F_easy`, `F_barre`, `Bm`, `B`, `Bb`, `Fm`, `Fsm`, `Csm`, `Cm`, `Gm`
  - 七和弦：`Cmaj7`, `C7`, `G7`, `D7`, `Dm7`, `A7`, `Am7`, `E7`, `Em7`, `B7`, `Fmaj7`
  - 色彩：`Cadd9`, `Dsus4`, `Asus2`, `Asus4`, `Esus4`, `Gsus4`
- `audio/ukulele/{和弦ID}.mp3`：
  - 基础开放：`C`, `Am`, `F`, `G`, `Em`, `Dm`, `A`, `D`, `Gm`, `Fm`, `Fsm`
  - 横按：`Bb`, `Bm`, `B`, `E`, `Cm`, `Csm`
  - 七和弦：`Cmaj7`, `C7`, `G7`, `D7`, `Dm7`, `A7`, `Am7`, `E7`, `Em7`, `Fmaj7`, `B7`
  - 色彩：`Cadd9`, `Dsus4`, `Gsus4`, `Asus4`
