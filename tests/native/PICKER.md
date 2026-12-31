# One file, two reported times

[Hosted Windows run](https://github.com/zaki-zzz/MtimeScope/actions/runs/52878604643) · [Collector](picker.cjs) · [Computer](picker-local.json) · [Runner](picker-hosted.json) · [中文](#中文)

The Windows WebKit build in Playwright 1.66.1 returned two values for the same file's `lastModified` during a synchronous loop. The [File API](https://w3c.github.io/FileAPI/#dfn-lastModified) describes a time in milliseconds since the Unix epoch. A second, explicitly constructed `File` served as the control. The blank page had only a file input. It never uploaded a file.

| Windows x64 | Source (UTC) | Exact reads | 1 second early | 123 ms early | Changes between adjacent reads |
|---|---|---:|---:|---:|---:|
| Local 26300 | 07:08:10.000 | 117 | 139 | 0 | 126 |
| Hosted 26100 | 07:08:10.000 | 190 | 66 | 0 | 98 |
| Local 26300 | 07:08:10.123 | 0 | 0 | 256 | 0 |
| Hosted 26100 | 07:08:10.123 | 0 | 0 | 256 | 0 |

Each row represents one selection and 256 reads of that same object, with 255 adjacent comparisons. Both source files were dated 2004-05-06. The collector verified the source nanoseconds before and after reading. WebKit reported version 27.2. Chromium 161.0.8219.4 and Firefox 162.0.1 returned the source time for every read in their corresponding rows. All constructed controls matched exactly.

The two WebKit runs agree on the presence of drift but differ in counts. Use the sequences to examine a failure mode. No estimate of its frequency among users follows from repeated reads of one selection. The test covers the Playwright Windows build and driver. Safari, manually selected files and the underlying cause remain untested.

### Replay or collect

From the repository root, `python -IB tests/native/picker_replay.py` reports both archives offline. Positive and negative offsets are relative to the disk time. The controls are interleaved with the reads. Run a fresh capture from a clean Windows checkout in a directory without `picker.json` using Node.js 22 and Python 3.11+.

~~~powershell
npm install --ignore-scripts --no-save --no-package-lock playwright-core@1.66.1
node node_modules/playwright-core/cli.js install --only-shell chromium firefox webkit
node tests/native/picker.cjs
python -IB tests/native/picker_replay.py picker.json
~~~

### 中文

只含文件选择框的空白页就能重现。每个引擎分别选择整秒和带 123 毫秒的文件各一次。每次选择后，在同一段同步循环里交替读取所选文件和手工构造的对照文件各 256 次。读前读后核对磁盘纳秒值。

整秒输入在两台 Windows 机器上各出现两个读数。本机 139 次提前一秒，云端 66 次。相邻两次读数分别变化了 126 次和 98 次。带 123 毫秒的输入，两个环境下 WebKit 的 256 次读取都少了 123 毫秒。Chromium、Firefox 和所有手工构造的对照都与原值一致。

运行 `python -IB tests/native/picker_replay.py` 离线复算。每行统计来自同一次选择，不能据此估算用户遇到问题的概率。范围限于 Playwright 的 Windows WebKit 构建与驱动。Safari、手动选择和底层成因仍待验证。
