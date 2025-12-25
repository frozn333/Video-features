import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';

function genId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function parseTimeToSeconds(input) {
  if (!input) return 0;
  const s = String(input).trim();
  if (!s) return 0;
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  const parts = s.split(':').map((p) => p.trim());
  if (parts.some((p) => p === '' || Number.isNaN(Number(p)))) return NaN;
  // supports mm:ss(.ms) or hh:mm:ss(.ms)
  if (parts.length === 2) {
    const [mm, ss] = parts;
    return Number(mm) * 60 + Number(ss);
  }
  if (parts.length === 3) {
    const [hh, mm, ss] = parts;
    return Number(hh) * 3600 + Number(mm) * 60 + Number(ss);
  }
  return NaN;
}

const VideoToolbox = () => {
  const [activeTab, setActiveTab] = useState('gif'); // 'gif', 'mp3'
  const [items, setItems] = useState([]); // [{ id, file, status, resultUrl, error }]
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');

  // Trim controls (shared)
  const [trimStart, setTrimStart] = useState('0'); // seconds or hh:mm:ss
  const [trimEnd, setTrimEnd] = useState(''); // seconds or hh:mm:ss
  const [trimDuration, setTrimDuration] = useState(''); // seconds

  // GIF controls
  const [gifFps, setGifFps] = useState('10');
  const [gifWidth, setGifWidth] = useState('320');
  const [gifDefaultDuration, setGifDefaultDuration] = useState('5');

  const ffmpegRef = useRef(new FFmpeg());

  // Nav indicator
  const navInnerRef = useRef(null);
  const btnRefs = useRef({});
  const [indicator, setIndicator] = useState({ x: 0, w: 0, ready: false });

  const [showAdvanced, setShowAdvanced] = useState(false);

  const load = async () => {
    const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm';
    const ffmpeg = ffmpegRef.current;
    
    ffmpeg.on('log', ({ message }) => {
      console.log(message);
      setStatus(message);
    });

    ffmpeg.on('progress', ({ progress }) => {
      setProgress(Math.round(progress * 100));
    });

    await ffmpeg.load({
      coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
      wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
    });
    setLoaded(true);
  };

  const resetState = () => {
    setItems([]);
    setError('');
    setStatus('');
    setProgress(0);
    setLoading(false);
    setShowAdvanced(false);
  };

  const handleFileChange = (e) => {
    setError('');
    setStatus('');
    setProgress(0);

    const files = Array.from(e.target.files || []);
    if (files.length === 0) {
      setItems([]);
      return;
    }

    setItems(
      files.map((file) => ({
        id: genId(),
        file,
        status: 'pending',
        resultUrl: '',
        error: '',
      }))
    );
  };

  const buildTrimArgs = () => {
    const startSec = parseTimeToSeconds(trimStart);
    const endSec = parseTimeToSeconds(trimEnd);
    const durSec = trimDuration ? Number(trimDuration) : NaN;

    if (Number.isNaN(startSec) || startSec < 0) {
      throw new Error('Invalid start time.');
    }
    if (trimEnd && (Number.isNaN(endSec) || endSec < 0)) {
      throw new Error('Invalid end time.');
    }
    if (trimDuration && (!Number.isFinite(durSec) || durSec <= 0)) {
      throw new Error('Invalid duration.');
    }

    // Determine duration if we have end time
    let duration = null;
    if (trimEnd) {
      duration = endSec - startSec;
      if (!Number.isFinite(duration) || duration <= 0) throw new Error('End time must be greater than start time.');
    } else if (trimDuration) {
      duration = durSec;
    }

    const args = [];
    if (startSec > 0) args.push('-ss', String(startSec));
    return { args, duration };
  };

  const convertToGif = async (file, id) => {
    const ffmpeg = ffmpegRef.current;
    if (!loaded) await load();

    const { args: trimArgs, duration: trimDur } = buildTrimArgs();
    const fps = Math.max(1, Math.min(60, Number(gifFps) || 10));
    const width = Math.max(64, Math.min(1920, Number(gifWidth) || 320));
    const fallbackDur = Math.max(1, Math.min(60, Number(gifDefaultDuration) || 5));
    const dur = trimDur ?? fallbackDur;

    const inputName = `input-${id}.mp4`;
    const outputName = `output-${id}.gif`;
    await ffmpeg.writeFile(inputName, await fetchFile(file));
    await ffmpeg.exec([...trimArgs, '-i', inputName, '-t', String(dur), '-vf', `fps=${fps},scale=${width}:-1:flags=lanczos`, outputName]);
    const data = await ffmpeg.readFile(outputName);
    return URL.createObjectURL(new Blob([data.buffer], { type: 'image/gif' }));
  };

  const convertToMp3 = async (file, id) => {
    const ffmpeg = ffmpegRef.current;
    if (!loaded) await load();

    const { args: trimArgs, duration: trimDur } = buildTrimArgs();
    const inputName = `input-${id}.mp4`;
    const outputName = `output-${id}.mp3`;
    await ffmpeg.writeFile(inputName, await fetchFile(file));
    const execArgs = [...trimArgs, '-i', inputName];
    if (trimDur != null) execArgs.push('-t', String(trimDur));
    execArgs.push('-vn', '-ab', '128k', '-ar', '44100', '-y', outputName);
    await ffmpeg.exec(execArgs);
    const data = await ffmpeg.readFile(outputName);
    return URL.createObjectURL(new Blob([data.buffer], { type: 'audio/mp3' }));
  };

  const handleConversion = async () => {
    if (items.length === 0) {
      setError('Source file required.');
      return;
    }
    setLoading(true);
    setError('');
    setProgress(0);
    setStatus('Initializing...');
    try {
      // Mark all pending
      setItems((prev) => prev.map((it) => ({ ...it, status: 'queued', error: '' })));

      for (const it of items) {
        setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, status: 'processing', error: '' } : x)));

        let url;
        if (activeTab === 'gif') {
          url = await convertToGif(it.file, it.id);
        } else {
          url = await convertToMp3(it.file, it.id);
        }

        setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, status: 'done', resultUrl: url } : x)));
      }

      setStatus('Success');
    } catch (err) {
      console.error(err);
      setError(err.message || 'Operation failed.');
      setStatus('Failed');
    } finally {
      setLoading(false);
    }
  };

  const removeItem = (id) => {
    setItems((prev) => prev.filter((x) => x.id !== id));
  };

  const isGif = activeTab === 'gif';
  const accept = isGif ? 'video/*' : 'video/*,audio/*';
  const hasAnyResult = useMemo(() => items.some((it) => !!it.resultUrl), [items]);

  // Update sliding nav indicator
  useLayoutEffect(() => {
    const navEl = navInnerRef.current;
    const btnEl = btnRefs.current?.[activeTab];
    if (!navEl || !btnEl) return;

    const update = () => {
      const x = btnEl.offsetLeft;
      const w = btnEl.offsetWidth;
      setIndicator({ x, w, ready: true });
    };

    // Run twice to handle font/layout settling
    update();
    requestAnimationFrame(update);

    const onResize = () => update();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [activeTab]);

  const NavButton = ({ id, label }) => (
    <button
      onClick={() => { setActiveTab(id); resetState(); }}
      className={`vt-nav-btn ${activeTab === id ? 'is-active' : ''}`}
      ref={(el) => {
        if (el) btnRefs.current[id] = el;
      }}
    >
      {label}
    </button>
  );

  return (
    <div style={{ minHeight: '100vh', width: '100%', background: '#000000', color: '#ffffff', fontFamily: "'Inter', sans-serif", display: 'flex', flexDirection: 'column' }}>
      
      {/* Navigation Bar */}
      <nav className="vt-nav">
        <div className="vt-nav-inner" ref={navInnerRef}>
          <NavButton id="gif" label="MP4 to GIF" />
          <NavButton id="mp3" label="MP4 to MP3" />
          <div
            className="vt-nav-indicator"
            style={{
              transform: `translateX(${indicator.x}px)`,
              width: indicator.w,
              opacity: indicator.ready ? 0.95 : 0,
            }}
          />
        </div>
      </nav>

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '2rem 1rem' }}>
        <div style={{ background: '#0a0a0a', borderRadius: '0.5rem', padding: '3.5rem 2.5rem', width: '100%', maxWidth: 440, border: '1px solid #262626' }}>
          
          <h1 style={{ margin: 0, fontWeight: 600, fontSize: '1.25rem', textAlign: 'center', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            {activeTab === 'gif' && 'MP4 to GIF'}
            {activeTab === 'mp3' && 'MP4 to MP3'}
          </h1>
          
          <p style={{ margin: '0.5rem 0 3rem', color: '#71717a', fontSize: '0.81rem', textAlign: 'center', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            High-performance local conversion
          </p>

          {/* Controls (minimal by default) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1.5rem' }}>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <input
                value={trimStart}
                onChange={(e) => setTrimStart(e.target.value)}
                placeholder="Start (s or mm:ss)"
                style={{ flex: 1, minWidth: 0, boxSizing: 'border-box', background: '#000', border: '1px solid #3f3f46', color: '#fff', padding: '0.6rem 0.75rem', borderRadius: '0.25rem', fontSize: '0.75rem', outline: 'none' }}
              />
              <input
                value={trimDuration}
                onChange={(e) => setTrimDuration(e.target.value)}
                placeholder="Duration (s, optional)"
                style={{ flex: 1, minWidth: 0, boxSizing: 'border-box', background: '#000', border: '1px solid #3f3f46', color: '#fff', padding: '0.6rem 0.75rem', borderRadius: '0.25rem', fontSize: '0.75rem', outline: 'none' }}
              />
            </div>

            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              style={{ width: '100%', background: 'transparent', border: '1px solid #262626', color: '#e4e4e7', padding: '0.55rem 0.75rem', borderRadius: '0.25rem', fontSize: '0.7rem', cursor: 'pointer', textTransform: 'uppercase', letterSpacing: '0.08em' }}
            >
              {showAdvanced ? 'Hide advanced' : 'Show advanced'}
            </button>

            {showAdvanced && (
              <>
                <input
                  value={trimEnd}
                  onChange={(e) => setTrimEnd(e.target.value)}
                  placeholder="End (optional, overrides duration)"
                  style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', background: '#000', border: '1px solid #3f3f46', color: '#fff', padding: '0.6rem 0.75rem', borderRadius: '0.25rem', fontSize: '0.75rem', outline: 'none' }}
                />

                {isGif && (
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <input
                      value={gifFps}
                      onChange={(e) => setGifFps(e.target.value)}
                      placeholder="FPS"
                      style={{ flex: 1, minWidth: 0, boxSizing: 'border-box', background: '#000', border: '1px solid #3f3f46', color: '#fff', padding: '0.6rem 0.75rem', borderRadius: '0.25rem', fontSize: '0.75rem', outline: 'none' }}
                    />
                    <input
                      value={gifWidth}
                      onChange={(e) => setGifWidth(e.target.value)}
                      placeholder="Width (px)"
                      style={{ flex: 1, minWidth: 0, boxSizing: 'border-box', background: '#000', border: '1px solid #3f3f46', color: '#fff', padding: '0.6rem 0.75rem', borderRadius: '0.25rem', fontSize: '0.75rem', outline: 'none' }}
                    />
                    <input
                      value={gifDefaultDuration}
                      onChange={(e) => setGifDefaultDuration(e.target.value)}
                      placeholder="Default secs"
                      style={{ flex: 1, minWidth: 0, boxSizing: 'border-box', background: '#000', border: '1px solid #3f3f46', color: '#fff', padding: '0.6rem 0.75rem', borderRadius: '0.25rem', fontSize: '0.75rem', outline: 'none' }}
                    />
                  </div>
                )}
              </>
            )}
          </div>

          <>
            <input type="file" multiple accept={accept} style={{ display: 'none' }} id="file-upload" onChange={handleFileChange} />
            <label htmlFor="file-upload" style={{ cursor: 'pointer', padding: '0.6rem 1.2rem', background: 'transparent', color: '#ffffff', borderRadius: '0.25rem', fontWeight: 500, fontSize: '0.75rem', marginBottom: '1.5rem', display: 'block', textAlign: 'center', border: '1px solid #3f3f46', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              {items.length > 0 ? 'Replace Source' : 'Select Source'}
            </label>
            
            {items.length > 0 && (
              <div style={{ width: '100%', marginBottom: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {items.map((it) => (
                  <div key={it.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', alignItems: 'center', border: '1px solid #262626', borderRadius: '0.25rem', padding: '0.5rem 0.75rem', background: '#000' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.75rem', color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.file.name}</div>
                      <div style={{ fontSize: '0.6rem', color: '#71717a', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{it.status}</div>
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                      {!loading && (
                        <button onClick={() => removeItem(it.id)} style={{ background: 'transparent', border: '1px solid #3f3f46', color: '#fff', padding: '0.35rem 0.6rem', borderRadius: '0.25rem', fontSize: '0.65rem', cursor: 'pointer', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>

          <button
            onClick={handleConversion}
            disabled={
              loading ||
              items.length === 0
            }
            style={{ width: '100%', padding: '0.9rem', background: '#ffffff', color: '#000000', border: 'none', borderRadius: '0.25rem', fontWeight: 600, fontSize: '0.75rem', cursor: loading ? 'not-allowed' : 'pointer', opacity: (loading || items.length === 0) ? 0.5 : 1, textTransform: 'uppercase', letterSpacing: '0.05em' }}
          >
            {loading ? (progress > 0 ? `Processing ${progress}%` : 'Processing...') : 'Generate Asset'}
          </button>

          {loading && (
            <div style={{ width: '100%', height: '2px', background: '#18181b', marginTop: '1.5rem', borderRadius: '1px', overflow: 'hidden' }}>
              <div style={{ width: `${progress}%`, height: '100%', background: '#ffffff', transition: 'width 0.3s ease' }} />
            </div>
          )}

          {status && !error && loading && (
            <p style={{ margin: '0.75rem 0 0', color: '#71717a', fontSize: '0.6rem', textAlign: 'center', textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {status}
            </p>
          )}

          {error && (
            <div style={{ marginTop: '1.5rem', color: '#ffffff', background: '#450a0a', padding: '0.75rem 1rem', borderRadius: '0.25rem', fontSize: '0.7rem', border: '1px solid #7f1d1d', textAlign: 'center', textTransform: 'uppercase' }}>
              {error}
            </div>
          )}

          {hasAnyResult && (
            <div style={{ marginTop: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {items.filter((it) => !!it.resultUrl).map((it) => (
                <div key={it.id} style={{ textAlign: 'center' }}>
                  <div style={{ border: '1px solid #262626', padding: '5px', borderRadius: '0.25rem', marginBottom: '1rem' }}>
                    {isGif ? (
                      <img src={it.resultUrl} alt="Result" style={{ width: '100%', display: 'block' }} />
                    ) : (
                      <audio src={it.resultUrl} controls style={{ width: '100%' }} />
                    )}
                  </div>
                  <a
                    href={it.resultUrl}
                    download={isGif ? 'output.gif' : 'output.mp3'}
                    style={{ color: '#ffffff', fontSize: '0.75rem', textDecoration: 'none', borderBottom: '1px solid #ffffff', paddingBottom: '2px', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                  >
                    Download Asset
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <footer style={{ padding: '2rem', textAlign: 'center', color: '#3f3f46', fontSize: '0.6rem', textTransform: 'uppercase', letterSpacing: '0.15em' }}>
        Terminal Logic &copy; {new Date().getFullYear()}
      </footer>
    </div>
  );
};

export default VideoToolbox;
