---
title: 用 Markdown 打通四个发布平台
tags: [Python, 自动化, Markdown]
platforms:
  juejin:
    author: 邓晓红
---

写完一篇技术文章，最耗时的往往不是写作，而是在四个后台之间反复粘贴、重新调格式、重新传图。

## 为什么需要统一发布

核心思路是把 Markdown 当作唯一输入，平台差异全部收敛进各自的适配器。

```ts
const run = await mdpub.publish("article.md", {
  platforms: ["juejin", "csdn", "zhihu"],
  draft: true,
});
```

| 平台 | 通道 | 原生 Markdown |
| --- | --- | --- |
| 掘金 | 浏览器会话 | 是 |
| 知乎 | 浏览器会话 | 否 |

- [x] 解析 frontmatter
- [ ] 人工确认后发布
