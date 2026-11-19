import { Download as DownloadIcon, ExternalLink, Globe, Monitor, Smartphone } from 'lucide-react';
import { ASSETS, downloadUrl, RELEASES_URL, SOURCE_URL } from '../config';
import { useT } from '../lib/i18n';

/** Solo en la versión web (TOTEM.html): enlaces a las versiones publicadas en GitHub. */
export function Download() {
  const t = useT();
  const d = t.download;
  const link = (href: string, label: string, primary = false) => (
    <a className={`btn ${primary ? 'btn-primary-soft' : ''}`} href={href} target="_blank" rel="noopener noreferrer">
      <DownloadIcon size={17} /> {label}
    </a>
  );
  return (
    <div className="screen">
      <h1>{d.title}</h1>
      <p className="muted" style={{ marginTop: 12 }}>{d.intro}</p>

      <div className="split"><div className="col-main">
        <section className="dl-card">
          <h2 className="dl-head"><Monitor size={22} /> Windows</h2>
          <p className="muted">{d.windows}</p>
          <div className="dl-actions">
            {link(downloadUrl(ASSETS.windows), d.installer, true)}
            {link(downloadUrl(ASSETS.portable), d.portable)}
          </div>
          <p className="faint">{d.windowsNote}</p>
        </section>

        <section className="dl-card">
          <h2 className="dl-head"><Smartphone size={22} /> Android</h2>
          <p className="muted">{d.android}</p>
          <div className="dl-actions">{link(downloadUrl(ASSETS.android), d.apk, true)}</div>
          <p className="faint">{d.androidNote}</p>
        </section>

        <section className="dl-card">
          <h2 className="dl-head"><Globe size={22} /> {d.extTitle}</h2>
          <p className="muted">{d.ext}</p>
          <div className="dl-actions">{link(downloadUrl(ASSETS.extension), d.extBtn, true)}</div>
          <ol className="dl-steps">{d.extSteps.map((s) => <li key={s}>{s}</li>)}</ol>
        </section>
      </div><aside className="col-side">
        <h2 className="side-first">{d.allTitle}</h2>
        <p className="muted">{d.all}</p>
        <div className="dl-actions" style={{ flexDirection: 'column' }}>
          <a className="btn" href={RELEASES_URL} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} /> {d.releases}</a>
          <a className="btn" href={SOURCE_URL} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} /> {d.source}</a>
        </div>
        <p className="faint" style={{ marginTop: 16 }}>{d.legal}</p>
      </aside></div>
    </div>
  );
}
