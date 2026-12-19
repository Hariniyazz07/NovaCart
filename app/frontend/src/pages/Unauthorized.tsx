import { Link } from 'react-router-dom';
import './Admin.css';

function Unauthorized() {
  return (
    <main id="main-content" className="admin-page">
      <section className="admin-card">
        <span className="admin-eyebrow">403 FORBIDDEN</span>
        <h1>Administrator access required</h1>
        <p>Your account does not have permission to view this page.</p>
        <Link className="admin-home-link" to="/">
          Return to store
        </Link>
      </section>
    </main>
  );
}

export default Unauthorized;
