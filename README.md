# 小程序项目

基于微信小程序云开发的AI图片生成应用。

## 🚀 功能特性

- ✅ 微信登录注册
- ✅ 用户资料管理
- ✅ 头像上传到云存储
- ✅ 个人画廊展示
- 🔄 AI图片生成（开发中）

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

### 2. 安装依赖
```bash
npm install
```

### 3. 配置环境变量
```bash
# 复制环境配置模板
cp .env.example .env

# 编辑 .env 文件，填入你的配置
```

### 4. 云开发配置
1. 在微信开发者工具中打开项目
2. 开通云开发，获得环境ID
3. 更新 `miniprogram/app.ts` 中的环境ID

### 5. 上传云函数
在微信开发者工具中：
- 右键 `cloudfunctions/login` → 上传并部署
- 右键 `cloudfunctions/userManager` → 上传并部署  
- 右键 `cloudfunctions/fileManager` → 上传并部署

### 6. 创建数据库集合
在云开发控制台创建以下集合：
- `users` - 用户信息
- `userImages` - 用户图片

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
│   └── fileManager/        # 文件管理
├── .env.example            # 环境配置模板
└── .gitignore             # Git忽略文件
```

## 🔐 环境变量说明

| 变量名 | 说明 | 示例 |
|--------|------|------|
| `CLOUD_ENV_ID` | 云开发环境ID | `test-3gij6eyo22d71d5a` |
| `WECHAT_APPID` | 微信小程序AppID | `wx9e613754e1dbd216` |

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
