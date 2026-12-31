# MtimeScope

**在本机比对文件修改时间与照片、PDF 或压缩包里记录的时间。**

**[对比四个示例文件](https://zaki-zzz.github.io/MtimeScope/?zh)** · [English](README.md) · [设计说明](DESIGN.md)

四个内置示例中，一张 JPEG 的两处时间相差 **225.2 天**。点「异常」单独查看它。核对自己的文件前请先清空示例，解析全程在浏览器本机完成。

[![虚构 JPEG 文件的外层时间、内嵌时间及下方标出的差值](preview-zh.png)](https://zaki-zzz.github.io/MtimeScope/?zh)

相关协议工作 · [LocalSend #3991](https://github.com/localsend/localsend/pull/3991) · [复算文件时间落盘实测](tests/README.md)

**同一个文件能读出两个时间吗？** 在两台 Windows 机器上，Playwright 的 WebKit 对同一个文件对象读出了相差一秒的时间。[查看空白页实验](tests/native/PICKER.md#中文)，或运行 `python -IB tests/native/picker_replay.py` 离线复算。

---

## 离线解析与漂移判定能力

| 泳道层级 | 本地解析的二进制结构（`Uint8Array` / Python 标准库） | 自动识别的失真模式 |
|---|---|---|
| **01 外层 FS / 传输层** | 浏览器 `File.lastModified`（毫秒）、Python `st_mtime_ns`（纳秒）、LocalSend v2 `metadata.modified`（RFC3339） | `CLOBBERED_MTIME`：网页上传/下载抹除外层修改时间 |
| **02 归档容器头** | **ZIP** MS-DOS 中央目录（2 秒粒度本地时间）对比 `0x5455` UTC 扩展时间戳（1 秒）与 `0x000a` NTFS `FILETIME`（100 纳秒）；**TAR** 八进制 `USTAR` 与亚秒级 `PAX` | `DOS_2S_ROUNDING`（奇秒 2 秒舍入漂移）与 `TZ_SKEW`（缺失 `0x5455` UTC 标记导致的时区偏移） |
| **03 内嵌媒体与文档** | **JPEG** `APP1` TIFF `ExifIFD`（`DateTimeOriginal` / `Digitized` / `OffsetTimeOriginal`）；**PNG** `tIME` 与 `eXIf`；**PDF** `/CreationDate` 与 `/ModDate` | 拍摄/成稿时间与外层文件修改时间出现跨天/跨月断层 |
| **04 自验证单文件凭据** | 导出锁死 `default-src 'none'` CSP 的独立单 `.html` 报告，内置 WebCrypto SHA-256 自校验徽章 | 即使多年后托管站点下线，单文件仍可离线自证数据未被篡改 |

---

## 快速上手

### 1. 纯浏览器零安装工作台
直接双击本地 [`index.html`](index.html) 或访问 **[zaki-zzz.github.io/MtimeScope](https://zaki-zzz.github.io/MtimeScope/)**：
- 点击 **重置为示例**，一键检视包含未修复网页上传 JPEG、PR `#3991` 保真 PNG、DOS 舍入 PDF 与 `0x5455` ZIP 的四件套基准样本。
- 切换至 **LocalSend v2 核对**，核验 `/api/localsend/v2/prepare-upload` 请求 JSON 是否包含带时区的 `metadata.modified` 时间戳。
- 点击 **导出 HTML**，生成带 SHA-256 自检徽章的离线单文件档案。

### 2. Python 3 标准库命令行（`mtimescope.py`）
仅需 Python 3.11+（零第三方依赖）：

```bash
# 以纳秒级 st_mtime_ns 扫描本地目录、照片批次或 .zip/.tar 归档
python mtimescope.py audit ./incoming-drop

# 对账源目录与接收目录：同时校验 SHA-256 内容一致性与 mtime 保真度
python mtimescope.py compare ./source-folder ./received-folder

# 校验 LocalSend Protocol v2 prepare-upload 元数据报文
python mtimescope.py localsend-v2 ./prepare-upload.json
```

---

## 自动化验证与证据边界

```bash
python -B design_gate.py
python -B -m unittest discover -v
node --test mtime_core_checks.cjs
node browser_smoke.cjs
```

- **证据边界**：时间戳差异反映传输链路剥离、缺少 UTC 扩展头或设备时钟偏差，属于需结合上下文复核的技术信号，不直接等同于人为篡改结论。
- **开源协议**：[MIT](LICENSE)
