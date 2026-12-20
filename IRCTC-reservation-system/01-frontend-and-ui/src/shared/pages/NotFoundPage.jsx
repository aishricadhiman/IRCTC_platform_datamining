import { Link } from 'react-router-dom';
import { TrainTrack } from 'lucide-react';
import { EmptyState } from '../ui/Feedback';
import { useDocumentTitle } from '../hooks/common';

export default function NotFoundPage() {
  useDocumentTitle('Page Not Found');
  return (
    <div className="container page narrow-page">
      <div className="card">
        <EmptyState icon={TrainTrack} title="Looks like this train has left the station" action={<Link to="/" className="btn btn-primary">Go to Home</Link>}>
          The page you are looking for does not exist or has been moved.
        </EmptyState>
      </div>
    </div>
  );
}
