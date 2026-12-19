// wx.downloadFile 立即返回 DownloadTask，临时文件路径由成功回调提供。
export function downloadImage(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    wx.downloadFile({
      url,
      success: ({ statusCode, tempFilePath }) => {
        if (statusCode === 200 && tempFilePath) resolve(tempFilePath);
        else reject(new Error('图片未能下载'));
      },
      fail: reject
    });
  });
}
