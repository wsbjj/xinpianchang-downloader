const assert = require('node:assert/strict');
const test = require('node:test');

const { formatDownloadMessage } = require('../src/renderer/status-format');

test('translates ffmpeg progress fields to Chinese labels', () => {
  const result = formatDownloadMessage(
    'frame= 751 fps= 73 q=-1.0 size= 17664KiB time=00:00:25.02 bitrate=5783.3kbits/s speed=2.42x elapsed=0:00:10.32'
  );

  assert.equal(
    result,
    '帧数：751  帧率：73  质量：-1.0  大小：17664KiB  时长：00:00:25.02  码率：5783.3kbits/s  速度：2.42x  已用：0:00:10.32'
  );
  assert.doesNotMatch(result, /frame=|fps=|bitrate=|elapsed=/);
});

test('keeps non-ffmpeg status messages unchanged', () => {
  assert.equal(formatDownloadMessage('正在尝试备用下载通道...'), '正在尝试备用下载通道...');
});
