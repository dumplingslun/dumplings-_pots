# 收件箱（inbox）

把写好的 Markdown 文章丢进这个文件夹，然后运行：

```sh
pnpm run publish-posts
```

（如果 pnpm 版本有问题，用 `npm run publish-posts`；或者直接双击项目根目录的 `publish.bat`，效果一样。）

脚本会自动完成：

1. 校验并读取文章 frontmatter
2. 移动到 `src/content/posts/<slug>/index.md`
3. 构建网站并生成搜索索引
4. 提交并推送到 GitHub
5. GitHub Actions 自动部署到 GitHub Pages

## 文章格式

```markdown
---
title: 文章标题
published: 2026-08-04
description: 一句话摘要
tags: [标签一, 标签二]
category: 分类
draft: false
slug: my-post
---

正文从这里开始...
```

说明：

- `title` 是唯一必填项；`published` 缺省时使用当天日期
- `slug` 决定 URL 中的路径（如 `/posts/my-post/`），缺省时使用文件名
- 校验失败的文件会留在 `inbox/` 里并提示原因，不会丢失
- 发布前想预览，可先写 `draft: true`，推上去后不会被构建
