const PHOTO_COUNT = 3;
const CANVAS_WIDTH = 750;
const CANVAS_HEIGHT = 1200;

function pad(value) { return value < 10 ? `0${value}` : `${value}`; }
function todayString() {
  const date = new Date();
  return `${date.getFullYear()}年${pad(date.getMonth() + 1)}月${pad(date.getDate())}日`;
}
function cloudEnabled() { return Boolean(wx.cloud && wx.cloud.uploadFile); }

Page({
  data: {
    today: todayString(),
    petName: '',
    status: '',
    photos: Array.from({ length: PHOTO_COUNT }, () => ({ path: '', fileID: '', uploading: false })),
    photoCount: 0,
    generating: false,
    reportPath: ''
  },

  onNameInput(event) { this.setData({ petName: event.detail.value, reportPath: '' }); },
  onStatusInput(event) { this.setData({ status: event.detail.value, reportPath: '' }); },

  choosePhoto(event) {
    const index = Number(event.currentTarget.dataset.index);
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success: (result) => {
        const selected = result.tempFiles[0];
        const photos = this.data.photos.slice();
        photos[index] = { path: selected.tempFilePath, fileID: '', uploading: true };
        this.setData({ photos, photoCount: photos.filter(photo => photo.path).length, reportPath: '' });
        this.uploadPhoto(index, selected.tempFilePath);
      },
      fail: (error) => {
        if (error.errMsg && error.errMsg.indexOf('cancel') >= 0) return;
        wx.showToast({ title: '未能选择照片', icon: 'none' });
      }
    });
  },

  async uploadPhoto(index, filePath) {
    if (!cloudEnabled()) {
      this.markUploadFailed(index);
      wx.showModal({ title: '需要启用云开发', content: '请在微信开发者工具中关联云开发环境后再上传照片。', showCancel: false });
      return;
    }
    try {
      const extension = (filePath.match(/\.([^.]+)$/) || [])[1] || 'jpg';
      const cloudPath = `boarding-reports/${Date.now()}-${index}-${Math.random().toString(36).slice(2)}.${extension}`;
      const result = await wx.cloud.uploadFile({ cloudPath, filePath });
      const photos = this.data.photos.slice();
      if (photos[index].path === filePath) photos[index] = { ...photos[index], fileID: result.fileID, uploading: false };
      this.setData({ photos });
    } catch (error) {
      this.markUploadFailed(index);
      wx.showModal({ title: '照片上传失败', content: '请检查云开发环境及网络，然后重新选择这张照片。', showCancel: false });
    }
  },

  markUploadFailed(index) {
    const photos = this.data.photos.slice();
    if (photos[index]) photos[index] = { ...photos[index], fileID: '', uploading: false };
    this.setData({ photos });
  },

  async getPhotoPaths() {
    const paths = [];
    for (const photo of this.data.photos) {
      if (!photo.path || !photo.fileID || photo.uploading) throw new Error('请先选好 3 张照片，并等待云端上传完成');
      const result = await wx.cloud.downloadFile({ fileID: photo.fileID });
      paths.push(result.tempFilePath);
    }
    return paths;
  },

  async generateReport() {
    const { petName, status, photos } = this.data;
    if (!petName.trim()) return wx.showToast({ title: '请填写宠物名字', icon: 'none' });
    if (!status.trim()) return wx.showToast({ title: '请填写今天的状态', icon: 'none' });
    if (photos.some(photo => !photo.path)) return wx.showToast({ title: '请添加 3 张照片', icon: 'none' });
    if (!cloudEnabled()) return wx.showToast({ title: '请先启用微信云开发', icon: 'none' });
    this.setData({ generating: true });
    try {
      const paths = await this.getPhotoPaths();
      await this.drawReport(paths);
    } catch (error) {
      wx.showToast({ title: error.message || '生成失败，请重试', icon: 'none', duration: 2500 });
    } finally {
      this.setData({ generating: false });
    }
  },

  async drawReport(paths) {
    const ctx = wx.createCanvasContext('reportCanvas', this);
    ctx.setFillStyle('#F7F2EA');
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    ctx.setFillStyle('#FFFFFF');
    ctx.fillRect(34, 34, 682, 1132);

    ctx.setFillStyle('#D87955');
    ctx.setFontSize(20);
    ctx.fillText('PET STAY  ·  DAILY NOTE', 72, 94);
    ctx.setFillStyle('#283A32');
    ctx.setFontSize(48);
    ctx.fillText('寄养日报', 72, 164);
    ctx.setFillStyle('#7B827B');
    ctx.setFontSize(24);
    ctx.fillText(this.data.today, 72, 210);
    ctx.setFillStyle('#EAE4DA');
    ctx.fillRect(72, 240, 606, 2);

    ctx.setFillStyle('#283A32');
    ctx.setFontSize(34);
    ctx.fillText(this.data.petName.trim(), 72, 300);
    ctx.setFillStyle('#D87955');
    ctx.setFontSize(22);
    ctx.fillText('今天的精彩瞬间', 72, 350);

    const imageInfos = await Promise.all(paths.map(path => new Promise((resolve, reject) => {
      wx.getImageInfo({ src: path, success: resolve, fail: reject });
    })));
    const photoY = 380;
    const photoW = 188;
    const photoH = 236;
    for (let i = 0; i < paths.length; i++) {
      const x = 72 + i * 202;
      this.drawCroppedImage(ctx, paths[i], imageInfos[i].width, imageInfos[i].height, x, photoY, photoW, photoH);
    }

    ctx.setFillStyle('#283A32');
    ctx.setFontSize(26);
    ctx.fillText('今日状态', 72, 674);
    ctx.setFillStyle('#68736B');
    ctx.setFontSize(23);
    this.drawWrappedText(ctx, this.data.status.trim(), 72, 720, 600, 39, 5);

    ctx.setFillStyle('#F5EEE4');
    ctx.fillRect(72, 1000, 606, 104);
    ctx.setFillStyle('#D87955');
    ctx.setFontSize(22);
    ctx.fillText('有爱相伴，安心成长', 96, 1044);
    ctx.setFillStyle('#7B827B');
    ctx.setFontSize(18);
    ctx.fillText('感谢您把今天托付给我们', 96, 1080);
    ctx.setFillStyle('#B0AAA0');
    ctx.setFontSize(16);
    ctx.fillText('PET BOARDING DAILY REPORT', 72, 1134);

    await new Promise(resolve => ctx.draw(false, resolve));
    const result = await new Promise((resolve, reject) => {
      wx.canvasToTempFilePath({
        canvasId: 'reportCanvas', x: 0, y: 0,
        width: CANVAS_WIDTH, height: CANVAS_HEIGHT,
        destWidth: CANVAS_WIDTH, destHeight: CANVAS_HEIGHT,
        fileType: 'png', quality: 1,
        success: resolve, fail: reject
      }, this);
    });
    this.setData({ reportPath: result.tempFilePath });
    wx.showToast({ title: '日报生成成功', icon: 'success' });
  },

  drawCroppedImage(ctx, path, sourceWidth, sourceHeight, x, y, width, height) {
    const sourceRatio = sourceWidth / sourceHeight;
    const targetRatio = width / height;
    let sx = 0; let sy = 0; let sw = sourceWidth; let sh = sourceHeight;
    if (sourceRatio > targetRatio) {
      sw = sourceHeight * targetRatio;
      sx = (sourceWidth - sw) / 2;
    } else {
      sh = sourceWidth / targetRatio;
      sy = (sourceHeight - sh) / 2;
    }
    ctx.drawImage(path, sx, sy, sw, sh, x, y, width, height);
  },

  drawWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
    let line = '';
    let lineNumber = 0;
    for (const character of text) {
      const candidate = line + character;
      if (line && ctx.measureText(candidate).width > maxWidth) {
        ctx.fillText(line, x, y + lineNumber * lineHeight);
        lineNumber++;
        line = character;
        if (lineNumber >= maxLines) return;
      } else {
        line = candidate;
      }
    }
    if (line && lineNumber < maxLines) ctx.fillText(line, x, y + lineNumber * lineHeight);
  },

  saveToAlbum() {
    if (!this.data.reportPath) return;
    wx.saveImageToPhotosAlbum({
      filePath: this.data.reportPath,
      success: () => wx.showToast({ title: '已保存到相册', icon: 'success' }),
      fail: (error) => {
        if (error.errMsg && (error.errMsg.includes('auth deny') || error.errMsg.includes('authorize'))) {
          wx.showModal({ title: '需要相册权限', content: '请在设置中允许保存图片到相册。', confirmText: '去设置', success: result => { if (result.confirm) wx.openSetting(); } });
        } else {
          wx.showToast({ title: '保存失败，请重试', icon: 'none' });
        }
      }
    });
  }
});
