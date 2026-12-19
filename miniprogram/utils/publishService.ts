import { downloadImage } from './downloadImage';

// 发布服务工具类
class PublishService {
  private static instance: PublishService;

  static getInstance(): PublishService {
    if (!PublishService.instance) {
      PublishService.instance = new PublishService();
    }
    return PublishService.instance;
  }

  /**
   * 发布作品到云端
   * @param options 发布选项
   */
  async publishWork(options: {
    imageUrl: string;
    promptText: string;
    actualPrompt?: string;
    size?: string;
    taskId?: string;
  }): Promise<{
    success: boolean;
    message?: string;
    data?: {
      imageId: string;
      cloudImageUrl: string;
      fileName: string;
    };
  }> {
    try {
      wx.showLoading({
        title: '发布中...',
        mask: true
      });

      const result = await wx.cloud.callFunction({
        name: 'publishWork',
        data: {
          action: 'publish',
          imageUrl: options.imageUrl,
          promptText: options.promptText,
          actualPrompt: options.actualPrompt,
          size: options.size,
          taskId: options.taskId
        }
      });

      wx.hideLoading();

      const response = result.result;
      if (!response || typeof response !== 'object') {
        return { success: false, message: '云函数未返回有效数据' };
      }
      if (response.success) {
        wx.showToast({
          title: '发布成功',
          icon: 'success'
        });
        return {
          success: true,
          message: '发布成功',
          data: response.data
        };
      } else {
        wx.showToast({
          title: response.message || '发布失败',
          icon: 'error'
        });
        return {
          success: false,
          message: response.message || '发布失败'
        };
      }

    } catch (error: any) {
      console.error('发布作品失败:', error);
      wx.hideLoading();
      wx.showToast({
        title: '发布失败',
        icon: 'error'
      });
      return {
        success: false,
        message: error.message || '发布失败'
      };
    }
  }

  /**
   * 获取用户发布的作品列表
   * @param page 页码（从1开始）
   * @param limit 每页数量
   */
  async getUserPublishedWorks(page: number = 1, limit: number = 20): Promise<{
    success: boolean;
    message?: string;
    data?: {
      works: any[];
      total: number;
      page: number;
      limit: number;
      hasMore: boolean;
    };
  }> {
    try {
      const result = await wx.cloud.callFunction({
        name: 'publishWork',
        data: {
          action: 'getUserWorks',
          page: page,
          limit: limit
        }
      });

      const response = result.result;
      if (!response || typeof response !== 'object') {
        return { success: false, message: '云函数未返回有效数据' };
      }
      if (response.success) {
        return {
          success: true,
          data: response.data
        };
      } else {
        return {
          success: false,
          message: response.message || '获取作品列表失败'
        };
      }

    } catch (error: any) {
      console.error('获取用户作品失败:', error);
      return {
        success: false,
        message: error.message || '获取作品列表失败'
      };
    }
  }

  /**
   * 删除已发布的作品
   * @param imageId 作品ID
   */
  async deletePublishedWork(imageId: string): Promise<{
    success: boolean;
    message?: string;
  }> {
    try {
      wx.showLoading({
        title: '删除中...',
        mask: true
      });

      const result = await wx.cloud.callFunction({
        name: 'publishWork',
        data: {
          action: 'deleteWork',
          imageId: imageId
        }
      });

      wx.hideLoading();

      const response = result.result;
      if (!response || typeof response !== 'object') {
        return { success: false, message: '云函数未返回有效数据' };
      }
      if (response.success) {
        wx.showToast({
          title: '删除成功',
          icon: 'success'
        });
        return {
          success: true,
          message: '删除成功'
        };
      } else {
        wx.showToast({
          title: response.message || '删除失败',
          icon: 'error'
        });
        return {
          success: false,
          message: response.message || '删除失败'
        };
      }

    } catch (error: any) {
      console.error('删除作品失败:', error);
      wx.hideLoading();
      wx.showToast({
        title: '删除失败',
        icon: 'error'
      });
      return {
        success: false,
        message: error.message || '删除失败'
      };
    }
  }

  /**
   * 预览云存储图片
   * @param cloudImageUrl 云存储图片URL
   */
  async previewCloudImage(cloudImageUrl: string): Promise<void> {
    try {
      // 获取临时链接
      const tempUrlResult = await wx.cloud.getTempFileURL({
        fileList: [cloudImageUrl]
      });

      if (tempUrlResult.fileList && tempUrlResult.fileList[0]?.tempFileURL) {
        wx.previewImage({
          urls: [tempUrlResult.fileList[0].tempFileURL]
        });
      } else {
        wx.showToast({
          title: '图片预览失败',
          icon: 'error'
        });
      }
    } catch (error) {
      console.error('预览图片失败:', error);
      wx.showToast({
        title: '图片预览失败',
        icon: 'error'
      });
    }
  }

  /**
   * 保存云存储图片到本地
   * @param cloudImageUrl 云存储图片URL
   */
  async saveCloudImageToLocal(cloudImageUrl: string): Promise<void> {
    try {
      wx.showLoading({
        title: '保存中...',
        mask: true
      });

      // 获取临时链接
      const tempUrlResult = await wx.cloud.getTempFileURL({
        fileList: [cloudImageUrl]
      });

      if (!tempUrlResult.fileList || !tempUrlResult.fileList[0]?.tempFileURL) {
        throw new Error('获取图片链接失败');
      }

      const tempFileURL = tempUrlResult.fileList[0].tempFileURL;

      // 下载图片
      const filePath = await downloadImage(tempFileURL);

      // 保存到相册
      await wx.saveImageToPhotosAlbum({
        filePath
      });

      wx.hideLoading();
      wx.showToast({
        title: '保存成功',
        icon: 'success'
      });

    } catch (error: any) {
      console.error('保存图片失败:', error);
      wx.hideLoading();
      
      if (error.errMsg && error.errMsg.includes('saveImageToPhotosAlbum:fail auth deny')) {
        wx.showModal({
          title: '保存失败',
          content: '需要您授权保存图片到相册',
          showCancel: true,
          confirmText: '去授权',
          success: (res) => {
            if (res.confirm) {
              wx.openSetting();
            }
          }
        });
      } else {
        wx.showToast({
          title: '保存失败',
          icon: 'error'
        });
      }
    }
  }
}

export default PublishService;
