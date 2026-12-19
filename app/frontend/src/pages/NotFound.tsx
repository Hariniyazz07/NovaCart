import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import './InfoPage.css';

function NotFound() {
  return (
    <main id="main-content" className="info-page not-found-page">
      <div className="info-hero">
        <div className="info-icon">
          <Compass />
        </div>
        <span className="info-eyebrow">404 NOT FOUND</span>
        <h1>Page not found<span>.</span></h1>
        <p>
          The page you are looking for does not exist or may have been moved.
        </p>
        <div className="not-found-actions">
          <Link to="/" className="primary-button">
            <ArrowLeft size={16} />
            Back to NovaCart
          </Link>
        </div>
      </div>
    </main>
  );
}

export default NotFound;
