// 文件管理云函数
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const users = db.collection('users')

// 云函数入口函数
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const { action, fileID, oldFileID } = event

  switch (action) {
    case 'updateAvatar':
      return await updateUserAvatar(wxContext.OPENID, fileID, oldFileID)
    case 'deleteFile':
      return await deleteCloudFile(fileID)
    default:
      return {
        success: false,
        message: '未知操作'
      }
  }
}

// 更新用户头像
async function updateUserAvatar(openid, newAvatarFileID, oldAvatarFileID) {
  try {
    // 更新数据库中的头像URL
    await users.where({
      _openid: openid
    }).update({
      data: {
        avatarUrl: newAvatarFileID,
        lastLoginTime: db.serverDate()
      }
    })

    // 删除旧的头像文件（如果存在且是云存储文件）
    if (oldAvatarFileID && oldAvatarFileID.startsWith('cloud://')) {
      try {
        await cloud.deleteFile({
          fileList: [oldAvatarFileID]
        })
        console.log('删除旧头像成功:', oldAvatarFileID)
      } catch (deleteError) {
        console.warn('删除旧头像失败:', deleteError)
        // 不影响主要流程，继续执行
      }
    }

    return {
      success: true,
      message: '头像更新成功',
      avatarUrl: newAvatarFileID
    }
  } catch (error) {
    console.error('更新头像失败:', error)
    return {
      success: false,
      message: '更新头像失败',
      error: error.message
    }
  }
}

// 删除云存储文件
async function deleteCloudFile(fileID) {
  try {
    const result = await cloud.deleteFile({
      fileList: [fileID]
    })

    return {
      success: true,
      message: '文件删除成功',
      result
    }
  } catch (error) {
    console.error('删除文件失败:', error)
    return {
      success: false,
      message: '删除文件失败',
      error: error.message
    }
  }
}
