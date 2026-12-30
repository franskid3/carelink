import { BRAND } from '../config.js';

export default function AuthShell({ title, subtitle, children }) {
  return (
    <div className="auth">
      <section className="auth-hero">
        <img className="crest" src={BRAND.logos.college} alt="College of Health Sciences, Federal University of Lafia crest" />
        <h2>Vital signs and patient records</h2>
        <p>
          Connected vitals monitoring, waiting room, consultation notes, prescriptions, lab results and patient
          accounts in one place.
        </p>
        {/* <div className="partners">
          <img src={BRAND.logos.nunsa} alt="NUNSA FULafia Chapter logo" />
          <span>In partnership with<br />{BRAND.association}</span>
        </div> */}
      </section>
      <section className="auth-panel">
        <div className="auth-box">
          <img className="uni-logo" src={BRAND.logos.university} alt="Federal University of Lafia logo" />
          <div className="center"><span className="proto">PROTOTYPE</span></div>
          <h1 style={{ marginTop: 8 }}>{title}</h1>
          <p className="sub">{subtitle}</p>
          {children}
        </div>
      </section>
    </div>
  );
}
