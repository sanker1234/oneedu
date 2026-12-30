import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, Target, TrendingUp, XCircle } from 'lucide-react';
import API from '../api/axios';
import { Alert, Badge, Button, ProgressBar, Skeleton } from './ui';
import { friendlyError } from '../lib/styles';

const JobMatchDisplay = ({ jobId }) => {
  const [matchData, setMatchData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchMatchScore = useCallback(async () => {
    if (!jobId) return;
    setLoading(true);
    setError('');
    try {
      const response = await API.get(`/user/jobs/match/${jobId}`);
      setMatchData(response.data?.data?.match || null);
    } catch (err) {
      setError(friendlyError(err, 'Failed to calculate the match score for this job.'));
      setMatchData(null);
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    void fetchMatchScore();
  }, [fetchMatchScore]);

  if (loading) {
    return (
      <div className="space-y-4" aria-label="Calculating job match">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-24 rounded-lg" />
        <Skeleton className="h-16 rounded-lg" />
      </div>
    );
  }

  if (error) {
    return (
      <Alert tone="error">
        {error}{' '}
        <button
          type="button"
          onClick={() => void fetchMatchScore()}
          className="inline-flex items-center gap-1 font-medium underline underline-offset-4 hover:text-ink"
        >
          <RefreshCw size={12} aria-hidden="true" /> Try again
        </button>
      </Alert>
    );
  }

  if (!matchData) {
    return <p className="text-sm text-muted">No match data is available for this job.</p>;
  }

  const {
    score,
    matchingSkills = [],
    missingSkills = [],
    totalRequirements = 0,
    matchedCount = 0,
    isScorable = score !== null && score !== undefined,
  } = matchData;

  if (!isScorable) {
    return (
      <div className="rounded-lg border border-line/80 bg-panel p-4 text-sm leading-relaxed text-muted">
        A match score is unavailable because this job has no recorded skill requirements. Add skills to your profile to
        make matching more useful across other roles.
      </div>
    );
  }

  const tone = score >= 80 ? 'success' : score >= 60 ? 'warning' : 'danger';
  const scoreText = score >= 80 ? 'Strong match' : score >= 60 ? 'Partial match' : 'Needs development';

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2.5">
        <Target size={17} className="text-forest" aria-hidden="true" />
        <h3 className="font-display text-lg font-semibold tracking-tight text-ink">Job match analysis</h3>
      </div>

      <div className="rounded-lg border border-line bg-panel p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm text-muted">Match score</p>
            <div className="mt-1.5 flex flex-wrap items-baseline gap-2.5">
              <span className="tabular font-display text-[2rem] font-semibold leading-none tracking-tight text-ink">{score}%</span>
              <Badge tone={tone}>{scoreText}</Badge>
            </div>
          </div>
          <p className="text-xs text-faint">
            {matchedCount} of {totalRequirements} requirement{totalRequirements === 1 ? '' : 's'} matched
          </p>
        </div>
        <ProgressBar
          value={score}
          tone={tone === 'danger' ? 'accent' : tone}
          className="mt-4 h-2"
          label="Job match score"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {matchingSkills.length > 0 ? (
          <div>
            <h4 className="flex items-center gap-2 text-sm font-medium text-ink">
              <CheckCircle2 size={15} className="text-forest" aria-hidden="true" />
              Matching skills <span className="text-faint">({matchingSkills.length})</span>
            </h4>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {matchingSkills.map((skill) => (
                <Badge key={skill} tone="success" icon={CheckCircle2}>
                  {skill}
                </Badge>
              ))}
            </div>
          </div>
        ) : null}

        {missingSkills.length > 0 ? (
          <div>
            <h4 className="flex items-center gap-2 text-sm font-medium text-ink">
              <XCircle size={15} className="text-clay" aria-hidden="true" />
              Missing skills <span className="text-faint">({missingSkills.length})</span>
            </h4>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {missingSkills.map((skill) => (
                <Badge key={skill} tone="danger" icon={XCircle}>
                  {skill}
                </Badge>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {matchingSkills.length === 0 && missingSkills.length === 0 ? (
        <p className="text-sm text-muted">
          No matching skills are listed yet. Record skills on your profile to improve your match signal.
        </p>
      ) : null}

      {score < 80 ? (
        <div className="flex items-start gap-3 rounded-lg border border-dust/25 bg-dust/[0.06] p-4">
          <TrendingUp size={16} className="mt-0.5 shrink-0 text-dust" aria-hidden="true" />
          <div>
            <h5 className="text-sm font-medium text-ink">Improve your match</h5>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Add the missing skills to your profile as you learn them, and the match score for this role will update.
            </p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="mt-2 -ml-3"
              onClick={() => void fetchMatchScore()}
              icon={RefreshCw}
            >
              Recalculate
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default JobMatchDisplay;
