(function attachStatusFormat(root) {
  const LABELS = {
    frame: '帧数',
    fps: '帧率',
    q: '质量',
    size: '大小',
    time: '时长',
    bitrate: '码率',
    speed: '速度',
    elapsed: '已用'
  };

  const FIELD_ORDER = ['frame', 'fps', 'q', 'size', 'time', 'bitrate', 'speed', 'elapsed'];

  function parseProgressFields(message) {
    const fields = new Map();
    const pattern = /\b(frame|fps|q|size|time|bitrate|speed|elapsed)=\s*([^\s]+)/g;
    let match;
    while ((match = pattern.exec(message)) !== null) {
      fields.set(match[1], match[2]);
    }
    return fields;
  }

  function formatDownloadMessage(message) {
    const text = String(message || '').trim();
    const fields = parseProgressFields(text);
    if (!fields.size) {
      return text;
    }

    return FIELD_ORDER
      .filter((field) => fields.has(field))
      .map((field) => `${LABELS[field]}：${fields.get(field)}`)
      .join('  ');
  }

  const api = { formatDownloadMessage };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }

  if (root) {
    root.xpcStatusFormat = api;
  }
})(typeof window !== 'undefined' ? window : null);
