// 阿里云文生图云函数
const cloud = require('wx-server-sdk')
const axios = require('axios')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const tasks = db.collection('imageTasks')

// 阿里云API配置
const DASHSCOPE_BASE_URL = 'https://dashscope.aliyuncs.com'
const API_KEY = process.env.DASHSCOPE_API_KEY

// 云函数入口函数
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const { action, prompt, taskId, negativePrompt, size = "1024*1024" } = event

  console.log('接收到请求:', { action, prompt, taskId, openid: wxContext.OPENID })

  switch (action) {
    case 'createTask':
      return await createImageTask(wxContext.OPENID, prompt, negativePrompt, size)
    case 'queryTask':
      return await queryTaskResult(wxContext.OPENID, taskId)
    case 'regenerate':
      return await regenerateImage(wxContext.OPENID, taskId)
    default:
      return {
        success: false,
        message: '未知操作'
      }
  }
}

// 创建图像生成任务
async function createImageTask(openid, prompt, negativePrompt, size) {
  try {
    if (!prompt || prompt.trim().length === 0) {
      return {
        success: false,
        message: '提示词不能为空'
      }
    }

    if (!API_KEY) {
      return {
        success: false,
        message: 'API密钥未配置'
      }
    }

    // 构建请求参数
    const requestData = {
      model: "wan2.2-t2i-plus",
      input: {
        prompt: prompt.trim()
      },
      parameters: {
        size: size,
        n: 1,
        watermark: false,
        prompt_extend: true
      }
    }

    // 添加反向提示词
    if (negativePrompt && negativePrompt.trim()) {
      requestData.input.negative_prompt = negativePrompt.trim()
    }

    console.log('发送请求到阿里云:', requestData)

    // 调用阿里云API创建任务
    const response = await axios.post(
      `${DASHSCOPE_BASE_URL}/api/v1/services/aigc/text2image/image-synthesis`,
      requestData,
      {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${API_KEY}`,
          'X-DashScope-Async': 'enable'
        },
        timeout: 30000 // 30秒超时
      }
    )

    console.log('阿里云API响应:', response.data)

    if (response.data.output && response.data.output.task_id) {
      const taskId = response.data.output.task_id
      const taskStatus = response.data.output.task_status

      // 保存任务到数据库
      const taskRecord = {
        _openid: openid,
        taskId: taskId,
        prompt: prompt,
        negativePrompt: negativePrompt || '',
        size: size,
        status: taskStatus,
        createTime: db.serverDate(),
        updateTime: db.serverDate(),
        requestId: response.data.request_id
      }

      await tasks.add({
        data: taskRecord
      })

      return {
        success: true,
        message: '任务创建成功',
        taskId: taskId,
        status: taskStatus
      }
    } else {
      throw new Error('阿里云API返回格式异常')
    }
  } catch (error) {
    console.error('创建任务失败:', error)
    
    let errorMessage = '创建任务失败'
    if (error.response) {
      console.error('API错误响应:', error.response.data)
      errorMessage = error.response.data.message || `API错误: ${error.response.status}`
    } else if (error.code === 'ECONNABORTED') {
      errorMessage = '请求超时，请重试'
    } else {
      errorMessage = error.message || '网络错误'
    }

    return {
      success: false,
      message: errorMessage,
      error: error.message
    }
  }
}

// 查询任务结果
async function queryTaskResult(openid, taskId) {
  try {
    if (!taskId) {
      return {
        success: false,
        message: '任务ID不能为空'
      }
    }

    if (!API_KEY) {
      return {
        success: false,
        message: 'API密钥未配置'
      }
    }

    console.log('查询任务结果:', taskId)

    // 调用阿里云API查询任务状态
    const response = await axios.get(
      `${DASHSCOPE_BASE_URL}/api/v1/tasks/${taskId}`,
      {
        headers: {
          'Authorization': `Bearer ${API_KEY}`
        },
        timeout: 15000 // 15秒超时
      }
    )

    console.log('任务查询结果:', response.data)

    const output = response.data.output
    if (!output) {
      throw new Error('API返回数据格式异常')
    }

    const taskStatus = output.task_status
    const results = output.results || []

    // 更新数据库中的任务状态
    const updateData = {
      status: taskStatus,
      updateTime: db.serverDate()
    }

    if (taskStatus === 'SUCCEEDED' && results.length > 0) {
      const result = results[0]
      updateData.imageUrl = result.url
      updateData.originalPrompt = result.orig_prompt
      updateData.actualPrompt = result.actual_prompt
      updateData.endTime = db.serverDate()
    } else if (taskStatus === 'FAILED') {
      updateData.errorMessage = output.message || '任务执行失败'
      updateData.endTime = db.serverDate()
    }

    await tasks.where({
      _openid: openid,
      taskId: taskId
    }).update({
      data: updateData
    })

    return {
      success: true,
      taskId: taskId,
      status: taskStatus,
      imageUrl: updateData.imageUrl,
      originalPrompt: updateData.originalPrompt,
      actualPrompt: updateData.actualPrompt,
      submitTime: output.submit_time,
      endTime: output.end_time,
      message: getStatusMessage(taskStatus)
    }
  } catch (error) {
    console.error('查询任务失败:', error)
    
    let errorMessage = '查询任务失败'
    if (error.response) {
      console.error('API错误响应:', error.response.data)
      errorMessage = error.response.data.message || `API错误: ${error.response.status}`
    } else if (error.code === 'ECONNABORTED') {
      errorMessage = '请求超时，请重试'
    } else {
      errorMessage = error.message || '网络错误'
    }

    return {
      success: false,
      message: errorMessage,
      error: error.message
    }
  }
}

// 重新生成图像
async function regenerateImage(openid, originalTaskId) {
  try {
    if (!originalTaskId) {
      return {
        success: false,
        message: '原任务ID不能为空'
      }
    }

    // 获取原任务信息
    const originalTask = await tasks.where({
      _openid: openid,
      taskId: originalTaskId
    }).get()

    if (originalTask.data.length === 0) {
      return {
        success: false,
        message: '原任务不存在'
      }
    }

    const original = originalTask.data[0]
    
    // 使用原任务的参数重新创建任务
    return await createImageTask(
      openid, 
      original.prompt, 
      original.negativePrompt, 
      original.size
    )
  } catch (error) {
    console.error('重新生成失败:', error)
    return {
      success: false,
      message: '重新生成失败',
      error: error.message
    }
  }
}

// 获取状态描述信息
function getStatusMessage(status) {
  const statusMap = {
    'PENDING': '任务排队中...',
    'RUNNING': '任务处理中...',
    'SUCCEEDED': '任务执行成功',
    'FAILED': '任务执行失败',
    'CANCELED': '任务已取消',
    'UNKNOWN': '任务状态未知'
  }
  return statusMap[status] || '未知状态'
}
