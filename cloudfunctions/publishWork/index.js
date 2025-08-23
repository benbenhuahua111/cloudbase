const cloud = require('wx-server-sdk')
const fetch = require('node-fetch');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()
const images = db.collection('images')
const users = db.collection('users')

/**
 * 发布作品到云存储和数据库
 * @param {string} openid 用户openid
 * @param {string} imageUrl 原始图片URL
 * @param {string} promptText 提示词
 * @param {string} actualPrompt 优化后的提示词
 * @param {string} size 图片尺寸
 * @param {string} taskId 任务ID
 */
async function publishWork(openid, imageUrl, promptText, actualPrompt, size, taskId) {
  try {
    console.log('开始发布作品:', { openid, imageUrl, promptText });

    // 1. 从外部URL下载图片
    console.log('开始下载图片...');
    const response = await fetch(imageUrl);
    if (!response.ok) {
      throw new Error(`下载图片失败: ${response.status} ${response.statusText}`);
    }
    
    const imageBuffer = await response.buffer();
    console.log('图片下载完成，大小:', imageBuffer.length);

    // 2. 生成唯一的文件名
    const timestamp = Date.now();
    const randomStr = Math.random().toString(36).substring(2, 8);
    const fileName = `${timestamp}_${randomStr}.jpg`;
    const cloudPath = `images/${fileName}`;

    // 3. 上传到云存储
    console.log('开始上传到云存储:', cloudPath);
    const uploadResult = await cloud.uploadFile({
      cloudPath: cloudPath,
      fileContent: imageBuffer,
    });

    if (!uploadResult.fileID) {
      throw new Error('上传到云存储失败');
    }

    console.log('云存储上传成功:', uploadResult.fileID);

    // 4. 获取用户信息
    const userResult = await users.where({ _openid: openid }).get();
    const userInfo = userResult.data[0] || { nickName: '匿名用户', avatarUrl: '' };

    // 5. 保存到images数据集
    const publishTime = db.serverDate();
    const imageRecord = {
      _openid: openid,
      taskId: taskId,
      originalImageUrl: imageUrl, // 原始阿里云图片URL
      cloudImageUrl: uploadResult.fileID, // 我们云存储的图片URL
      promptText: promptText,
      actualPrompt: actualPrompt || promptText,
      size: size,
      fileName: fileName,
      cloudPath: cloudPath,
      // 用户信息
      userNickName: userInfo.nickName,
      userAvatarUrl: userInfo.avatarUrl,
      // 统计信息
      viewCount: 0,
      likeCount: 0,
      downloadCount: 0,
      // 时间信息
      publishTime: publishTime,
      createTime: publishTime,
      updateTime: publishTime,
      // 状态信息
      isPublic: true,
      isDeleted: false
    };

    const insertResult = await images.add({
      data: imageRecord
    });

    if (!insertResult._id) {
      throw new Error('保存到数据库失败');
    }

    console.log('作品发布成功:', insertResult._id);

    // 6. 更新用户统计信息
    try {
      await users.where({ _openid: openid }).update({
        data: {
          publishedCount: db.command.inc(1),
          lastPublishTime: publishTime,
          updateTime: publishTime
        }
      });
    } catch (error) {
      console.warn('更新用户统计失败:', error);
    }

    return {
      success: true,
      message: '作品发布成功',
      data: {
        imageId: insertResult._id,
        cloudImageUrl: uploadResult.fileID,
        fileName: fileName
      }
    };

  } catch (error) {
    console.error('发布作品失败:', error);
    return {
      success: false,
      message: error.message || '发布作品失败',
      error: error.toString()
    };
  }
}

/**
 * 获取用户发布的作品列表
 * @param {string} openid 用户openid
 * @param {number} page 页码（从1开始）
 * @param {number} limit 每页数量
 */
async function getUserPublishedWorks(openid, page = 1, limit = 20) {
  try {
    const skip = (page - 1) * limit;
    
    const result = await images
      .where({ 
        _openid: openid,
        isDeleted: false 
      })
      .orderBy('publishTime', 'desc')
      .skip(skip)
      .limit(limit)
      .get();

    // 获取总数
    const countResult = await images
      .where({ 
        _openid: openid,
        isDeleted: false 
      })
      .count();

    return {
      success: true,
      data: {
        works: result.data,
        total: countResult.total,
        page: page,
        limit: limit,
        hasMore: skip + result.data.length < countResult.total
      }
    };

  } catch (error) {
    console.error('获取用户作品失败:', error);
    return {
      success: false,
      message: error.message || '获取用户作品失败',
      error: error.toString()
    };
  }
}

/**
 * 删除已发布的作品
 * @param {string} openid 用户openid
 * @param {string} imageId 作品ID
 */
async function deletePublishedWork(openid, imageId) {
  try {
    // 查找作品
    const workResult = await images.doc(imageId).get();
    if (!workResult.data) {
      return { success: false, message: '作品不存在' };
    }

    const work = workResult.data;
    if (work._openid !== openid) {
      return { success: false, message: '无权限删除此作品' };
    }

    // 标记为删除（软删除）
    await images.doc(imageId).update({
      data: {
        isDeleted: true,
        deleteTime: db.serverDate(),
        updateTime: db.serverDate()
      }
    });

    // 可选：删除云存储文件
    try {
      if (work.cloudImageUrl) {
        await cloud.deleteFile({
          fileList: [work.cloudImageUrl]
        });
      }
    } catch (error) {
      console.warn('删除云存储文件失败:', error);
    }

    // 更新用户统计
    try {
      await users.where({ _openid: openid }).update({
        data: {
          publishedCount: db.command.inc(-1),
          updateTime: db.serverDate()
        }
      });
    } catch (error) {
      console.warn('更新用户统计失败:', error);
    }

    return {
      success: true,
      message: '作品删除成功'
    };

  } catch (error) {
    console.error('删除作品失败:', error);
    return {
      success: false,
      message: error.message || '删除作品失败',
      error: error.toString()
    };
  }
}

/**
 * 云函数主入口
 */
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const { action, imageUrl, promptText, actualPrompt, size, taskId, page, limit, imageId } = event

  console.log('云函数调用:', { action, openid: wxContext.OPENID });

  switch (action) {
    case 'publish':
      return await publishWork(
        wxContext.OPENID, 
        imageUrl, 
        promptText, 
        actualPrompt, 
        size, 
        taskId
      );
      
    case 'getUserWorks':
      return await getUserPublishedWorks(
        wxContext.OPENID, 
        page, 
        limit
      );
      
    case 'deleteWork':
      return await deletePublishedWork(
        wxContext.OPENID, 
        imageId
      );
      
    default:
      return {
        success: false,
        message: '未知操作类型'
      };
  }
}
