# MtimeScope（时间戳保真与多源裂变核查台）

[English](README.md) · **在线离线工作台**：[zaki-zzz.github.io/MtimeScope](https://zaki-zzz.github.io/MtimeScope/) · [工程美学契约](DESIGN.md)

**零后端文件多时间戳裂变法证时间线、内嵌元数据漂移检测器与 LocalSend Protocol v2 元数据保真工作台。**

当文件经过网页表单上传、ZIP/TAR 打包、聊天软件转发或未打补丁的局域网 Web 链接传输时，外层文件系统修改时间（`mtime`）往往会被静默重置为“当前传输时刻”，而文件内部的二进制头仍保留着真实生成时间。承接 [`localsend/localsend#3991`](https://github.com/localsend/localsend/pull/3991)（修复通过网页链接上传文件时的原始 `mtime` 保真）的真实工程实践，**MtimeScope** 在纯浏览器本地内存（**0 字节上传**）或零依赖 Python 3 标准库 CLI 中，将单件文件或归档裂变为**四泳道 UTC 法证时间轴**。

![MtimeScope 工作台预览](preview.png)

---

## 离线解析与漂移判定能力

| 泳道层级 | 本地解析的二进制结构（`Uint8Array` / Python 标准库） | 自动识别的失真模式 |
|---|---|---|
| **01 外层 FS / 传输层** | 浏览器 `File.lastModified`（毫秒）、Python `st_mtime_ns`（纳秒）、LocalSend v2 `modified`（RFC3339） | `CLOBBERED_MTIME`：网页上传/下载抹除外层修改时间 |
| **02 归档容器头** | **ZIP** MS-DOS 中央目录（2 秒粒度本地时间）对比 `0x5455` UTC 扩展时间戳（1 秒）与 `0x000a` NTFS `FILETIME`（100 纳秒）；**TAR** 八进制 `USTAR` 与亚秒级 `PAX` | `DOS_2S_ROUNDING`（奇秒 2 秒舍入漂移）与 `TZ_SKEW`（缺失 `0x5455` UTC 标记导致的时区偏移） |
| **03 内嵌媒体与文档** | **JPEG** `APP1` TIFF `ExifIFD`（`DateTimeOriginal` / `Digitized` / `OffsetTimeOriginal`）；**PNG** `tIME` 与 `eXIf`；**PDF** `/CreationDate` 与 `/ModDate` | 拍摄/成稿时间与外层文件修改时间出现跨天/跨月断层 |
| **04 自验证单文件凭据** | 导出锁死 `default-src 'none'` CSP 的独立单 `.html` 报告，内置 WebCrypto SHA-256 自校验徽章 | 即使多年后托管站点下线，单文件仍可离线自证数据未被篡改 |

---

## 快速上手

### 1. 纯浏览器零安装工作台
直接双击本地 [`index.html`](index.html) 或访问 **[zaki-zzz.github.io/MtimeScope](https://zaki-zzz.github.io/MtimeScope/)**：
- 点击 **加载传输失真法证样本 (#3991)**，一键检视包含未修复网页上传 JPEG、PR `#3991` 保真 PNG、DOS 舍入 PDF 与 `0x5455` ZIP 的四件套基准样本。
- 切换至 **LocalSend Protocol v2 元数据审计**，核验 `/api/localsend/v2/prepare-upload` 请求 JSON 是否完整携带 RFC3339 `modified` 时间戳。
- 点击 **导出自验证单 HTML 凭据 ↓**，生成带 SHA-256 自检徽章的离线单文件档案。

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
