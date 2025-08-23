// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const users = db.collection('users')

// 云函数入口函数
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const { action, userInfo } = event

  switch (action) {
    case 'register':
      return await registerUser(wxContext.OPENID, userInfo)
    case 'getUserInfo':
      return await getUserInfo(wxContext.OPENID)
    case 'updateUserInfo':
      return await updateUserInfo(wxContext.OPENID, userInfo)
    default:
      return {
        success: false,
        message: '未知操作'
      }
  }
}

// 注册用户
async function registerUser(openid, userInfo) {
  try {
    // 检查用户是否已存在
    const existingUser = await users.where({
      _openid: openid
    }).get()

    if (existingUser.data.length > 0) {
      // 用户已存在，更新用户信息
      await users.where({
        _openid: openid
      }).update({
        data: {
          ...userInfo,
          lastLoginTime: db.serverDate()
        }
      })

      return {
        success: true,
        message: '用户信息更新成功',
        userInfo: {
          ...userInfo,
          openid
        }
      }
    } else {
      // 新用户，创建用户记录
      const result = await users.add({
        data: {
          ...userInfo,
          _openid: openid,
          createTime: db.serverDate(),
          lastLoginTime: db.serverDate(),
          imageCount: 0 // 生成图片数量
        }
      })

      return {
        success: true,
        message: '用户注册成功',
        userInfo: {
          ...userInfo,
          openid,
          _id: result._id
        }
      }
    }
  } catch (error) {
    console.error('注册用户失败:', error)
    return {
      success: false,
      message: '注册失败',
      error: error.message
    }
  }
}

// 获取用户信息
async function getUserInfo(openid) {
  try {
    const result = await users.where({
      _openid: openid
    }).get()

    if (result.data.length > 0) {
      return {
        success: true,
        userInfo: result.data[0]
      }
    } else {
      return {
        success: false,
        message: '用户不存在'
      }
    }
  } catch (error) {
    console.error('获取用户信息失败:', error)
    return {
      success: false,
      message: '获取用户信息失败',
      error: error.message
    }
  }
}

// 更新用户信息
async function updateUserInfo(openid, userInfo) {
  try {
    await users.where({
      _openid: openid
    }).update({
      data: {
        ...userInfo,
        lastLoginTime: db.serverDate()
      }
    })

    return {
      success: true,
      message: '用户信息更新成功'
    }
  } catch (error) {
    console.error('更新用户信息失败:', error)
    return {
      success: false,
      message: '更新用户信息失败',
      error: error.message
    }
  }
}
