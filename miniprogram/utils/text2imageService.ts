// 文生图服务工具类
interface CreateTaskParams {
  prompt: string;
  negativePrompt?: string;
  size?: string;
}

export interface TaskResult {
  success: boolean;
  taskId?: string;
  status?: string;
  imageUrl?: string;
  originalPrompt?: string;
  actualPrompt?: string;
  submitTime?: string;
  endTime?: string;
  message?: string;
  error?: any;
}

class Text2ImageService {
  private static instance: Text2ImageService;
  
  static getInstance(): Text2ImageService {
    if (!Text2ImageService.instance) {
      Text2ImageService.instance = new Text2ImageService();
    }
    return Text2ImageService.instance;
  }

  // 创建文生图任务
  async createTask(params: CreateTaskParams): Promise<TaskResult> {
    try {
      const { prompt, negativePrompt, size = "1024*1024" } = params;
      
      if (!prompt || prompt.trim().length === 0) {
        return {
          success: false,
          message: '请输入提示词'
        };
      }

      if (prompt.trim().length > 800) {
        return {
          success: false,
          message: '提示词不能超过800个字符'
        };
      }

      const result = await wx.cloud.callFunction({
        name: 'text2image',
        data: {
          action: 'createTask',
          prompt: prompt.trim(),
          negativePrompt: negativePrompt?.trim(),
          size: size
        }
      });

      return result.result as TaskResult;
    } catch (error) {
      console.error('创建任务失败:', error);
      return {
        success: false,
        message: '创建任务失败',
        error
      };
    }
  }

  // 查询任务结果
  async queryTask(taskId: string): Promise<TaskResult> {
    try {
      if (!taskId) {
        return {
          success: false,
          message: '任务ID不能为空'
        };
      }

      const result = await wx.cloud.callFunction({
        name: 'text2image',
        data: {
          action: 'queryTask',
          taskId: taskId
        }
      });

      return result.result as TaskResult;
    } catch (error) {
      console.error('查询任务失败:', error);
      return {
        success: false,
        message: '查询任务失败',
        error
      };
    }
  }

  // 重新生成图像
  async regenerateImage(taskId: string): Promise<TaskResult> {
    try {
      if (!taskId) {
        return {
          success: false,
          message: '任务ID不能为空'
        };
      }

      const result = await wx.cloud.callFunction({
        name: 'text2image',
        data: {
          action: 'regenerate',
          taskId: taskId
        }
      });

      return result.result as TaskResult;
    } catch (error) {
      console.error('重新生成失败:', error);
      return {
        success: false,
        message: '重新生成失败',
        error
      };
    }
  }

  // 获取任务状态描述
  getStatusDescription(status: string): string {
    const statusMap: { [key: string]: string } = {
      'PENDING': '排队中',
      'RUNNING': '生成中',
      'SUCCEEDED': '已完成',
      'FAILED': '生成失败',
      'CANCELED': '已取消',
      'UNKNOWN': '状态未知'
    };
    return statusMap[status] || '未知状态';
  }

  // 获取状态图标
  getStatusIcon(status: string): string {
    const iconMap: { [key: string]: string } = {
      'PENDING': '⏳',
      'RUNNING': '🔄',
      'SUCCEEDED': '✅',
      'FAILED': '❌',
      'CANCELED': '⚠️',
      'UNKNOWN': '❓'
    };
    return iconMap[status] || '❓';
  }

  // 检查任务是否完成
  isTaskCompleted(status: string): boolean {
    return ['SUCCEEDED', 'FAILED', 'CANCELED'].includes(status);
  }

  // 检查任务是否成功
  isTaskSucceeded(status: string): boolean {
    return status === 'SUCCEEDED';
  }

  // 验证图片尺寸
  validateImageSize(size: string): boolean {
    const validSizes = [
      '512*512', '512*768', '512*1024',
      '768*512', '768*768', '768*1024',
      '1024*512', '1024*768', '1024*1024',
      '1024*1440', '1440*1024'
    ];
    return validSizes.includes(size);
  }

  // 获取推荐的图片尺寸选项
  getImageSizeOptions(): Array<{label: string, value: string}> {
    return [
      { label: '正方形 (1024×1024)', value: '1024*1024' },
      { label: '竖屏 (768×1024)', value: '768*1024' },
      { label: '横屏 (1024×768)', value: '1024*768' },
      { label: '超宽屏 (1440×1024)', value: '1440*1024' },
      { label: '超高屏 (1024×1440)', value: '1024*1440' }
    ];
  }
}

export default Text2ImageService;
