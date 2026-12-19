# AI 画廊 · 微信小程序

输入描述，选择画幅，提交文生图任务。结果页可以暂停查询、恢复进度，并在图片加载后保存或确认发布。个人画廊和首页的来源不同，首页当前使用示例数据。

[查看任务流程、回归结果与真机验收步骤](docs/generation-check.md)

## 先在本地验证

使用 Node.js 24 和 npm，在独立检出的项目根目录执行以下命令。仓库历史中包含生成的依赖目录，安装时会重新构建这些本地依赖。

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck
npm test
```

25 项页面用例模拟微信接口和云函数响应。另有 4 项用例实际运行文生图与发布云函数的入口，在内存中模拟模型接口、数据库和文件存储。两组测试均无需密钥，不会发送图片、消耗生成额度或写入相册。

真实发布会将图片、描述和优化后的提示词标为公开，并关联昵称和头像。仅需自用时可选择保存图片。

## 📦 技术栈

- **前端**: 微信小程序 + TypeScript + TDesign
- **后端**: 微信云开发
- **数据库**: 云数据库
- **存储**: 云存储
- **云函数**: Node.js

## 🛠️ 开发环境配置

### 1. 克隆项目

```bash
git clone https://github.com/benbenhuahua111/cloudbase.git
cd cloudbase
```

### 2. 准备开发环境

1. 完成上面的本地验证。用微信开发者工具导入项目根目录，在测试环境确认小程序 AppID、云开发环境和 npm 构建结果。
2. 客户端初始化配置位于 `miniprogram/app.ts`。不要把密钥放进小程序或 Git。单纯复制根目录的环境变量模板不会自动配置云函数。
3. 在测试云环境准备 `users`、`imageTasks` 和 `images` 集合，分别存储用户、生成任务和发布作品。
4. 云端联调涉及 `login`、`userManager`、`fileManager`、`text2image`、`publishWork` 五个云函数及各自依赖。出图服务从 `text2image` 的云端环境读取 `DASHSCOPE_API_KEY`。
5. 真实模型请求可能消耗额度。登录、模型响应、相册与发布须另做联调，不能用本地测试代替。

## 📁 项目结构

```
├── miniprogram/              # 小程序主目录
│   ├── app.ts               # 应用入口
│   ├── pages/               # 页面
│   │   ├── home/           # 首页
│   │   ├── create/         # 创作页
│   │   ├── profile/        # 个人页
│   │   └── generated/      # 生成结果页
│   └── utils/              # 工具类
│       └── userService.ts  # 用户服务
├── cloudfunctions/          # 云函数
│   ├── login/              # 登录函数
│   ├── userManager/        # 用户管理
│   ├── fileManager/        # 文件管理
│   ├── text2image/         # 创建和查询图片任务
│   └── publishWork/        # 发布作品与个人画廊
├── tests/                   # 页面流程回归测试
├── .env.example            # 环境配置模板
└── .gitignore             # Git忽略文件
```

## 📝 开发说明

### 用户登录流程
1. 用户点击登录按钮
2. 调用 `wx.getUserProfile` 获取用户信息
3. 调用 `login` 云函数获取 openid
4. 调用 `userManager` 云函数注册/更新用户信息

### 头像上传流程
1. 用户选择图片
2. 上传到云存储 `/avatars/{userId}.jpg`
3. 调用 `fileManager` 云函数更新用户头像URL
4. 自动删除旧头像文件

## 🚫 注意事项

- ⚠️ 不要将 `.env` 文件提交到 Git
- ⚠️ 确保云函数权限配置正确
- ⚠️ 定期备份云数据库数据

## 📄 License

MIT License
