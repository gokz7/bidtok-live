import { useEffect, useMemo, useRef } from 'react';
import { ImagePlus, Video, X } from 'lucide-react';

// Photo/video picker. `file` lives in the parent; this shows a preview and a remove button.
export default function MediaPicker({ file, onChange, accept = 'image/*', label = 'Add photo', video = false }) {
  const input = useRef(null);
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);
  const Icon = video ? Video : ImagePlus;

  return (
    <div>
      <input ref={input} type="file" accept={accept} hidden onChange={(e) => { onChange(e.target.files?.[0] || null); e.target.value = ''; }} />
      {file ? (
        <div className="picked">
          {file.type.startsWith('video/') ? <video src={preview} muted playsInline /> : <img src={preview} alt="" />}
          <button type="button" className="icon-btn x" onClick={() => onChange(null)} aria-label="Remove"><X size={16} /></button>
        </div>
      ) : (
        <button type="button" className="btn btn-ghost btn-block" onClick={() => input.current?.click()}><Icon size={18} /> {label}</button>
      )}
    </div>
  );
}
