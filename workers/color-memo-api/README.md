# 国内小红书抓图服务

在能直接访问国内小红书公开笔记的主机上，从仓库根目录运行：

```sh
node workers/color-memo-api/domestic-relay.js
```

服务监听 `127.0.0.1:17853`。在同一台主机上运行 Cloudflare Tunnel，使用 QUIC，并将 Workers VPC 的 HTTP 服务指向该端口。将此 VPC 服务绑定到 `color-memo-api` Worker 的 `DOMESTIC_NOTES`。Worker 的千问密钥通过独立的 `QWEN_API_KEY` Secret 提供。

上线后用国内小红书分享链接检查 `POST /api/parse-social-note`。成功响应包含正文、配图和原笔记地址。主机离线时 Worker 会尝试直接读取公开笔记，页面也支持粘贴文字或上传截图。
