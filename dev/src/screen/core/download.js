// 파일로 내려받기

export function download(name, content, mime) {
  const bom = mime === 'text/csv' ? '\ufeff' : '';
  downloadBlob(name, new Blob([bom + content], { type: mime + ';charset=utf-8' }));
}
export function downloadBlob(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.target = '_self';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000); // 큰 묶음도 내려받기가 시작될 때까지 넉넉히
}
