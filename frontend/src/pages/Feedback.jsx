import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, MessageSquare, Send, Star } from 'lucide-react';
import API from '../api/axios';
import PageTransition from '../components/PageTransition';
import { Alert, Button, Field, Textarea } from '../components/ui';
import { cx, friendlyError } from '../lib/styles';

const ratingWords = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

const StarRating = ({ rating, onChange, disabled = false }) => (
  <div>
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Rating from 1 to 5 stars">
      {[1, 2, 3, 4, 5].map((value) => {
        const active = rating >= value;
        return (
          <button
            key={value}
            type="button"
            onClick={() => onChange(value)}
            disabled={disabled}
            aria-label={`${value} star${value === 1 ? '' : 's'}`}
            aria-pressed={rating === value}
            className={cx(
              'flex h-11 w-11 items-center justify-center rounded-md border transition-colors disabled:cursor-not-allowed disabled:opacity-60',
              active
                ? 'border-brass/50 bg-brass/15 text-brass'
                : 'border-line bg-panel text-faint hover:border-brass/40 hover:text-brass'
            )}
          >
            <Star size={20} fill={active ? 'currentColor' : 'none'} aria-hidden="true" />
          </button>
        );
      })}
    </div>
    <p className="mt-3 text-sm text-muted" aria-live="polite">
      <span className="font-medium text-ink">{rating} of 5</span>
      {ratingWords[rating] ? <span> · {ratingWords[rating]}</span> : null}
    </p>
  </div>
);

const Feedback = () => {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submittedRating, setSubmittedRating] = useState(5);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const trimmed = comment.trim();
    if (!trimmed) {
      setFieldError('Write a short comment before sending your feedback.');
      setError('');
      return;
    }
    setFieldError('');
    setError('');
    setLoading(true);
    try {
      await API.post('/user/feedback', { rating, comment: trimmed });
      setSubmittedRating(rating);
      setSubmitted(true);
    } catch (err) {
      setError(friendlyError(err, 'Failed to submit feedback. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setRating(5);
    setComment('');
    setFieldError('');
    setError('');
    setSubmitted(false);
  };

  return (
    <PageTransition>
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-2 text-[13px] text-muted transition-colors hover:text-ink"
        >
          <ArrowLeft size={15} aria-hidden="true" /> Back to dashboard
        </Link>

        {submitted ? (
          <section className="mt-8 border-y border-line py-14 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-forest/25 bg-forest/[0.06] text-forest">
              <CheckCircle2 size={26} aria-hidden="true" />
            </span>
            <h1 className="mx-auto mt-6 max-w-lg text-balance font-display text-[2.1rem] font-semibold leading-tight tracking-tight text-ink sm:text-[2.6rem]">
              Thank you for the feedback.
            </h1>
            <p className="mx-auto mt-3 max-w-md text-pretty text-sm leading-relaxed text-muted">
              Your response has been recorded and will help shape what gets improved next on OneEdu.
            </p>
            <div className="mx-auto mt-7 flex w-fit flex-wrap items-center justify-center gap-3 border-y border-line px-1 py-3">
              <span className="flex items-center gap-1 text-brass" aria-hidden="true">
                {Array.from({ length: 5 }, (_, index) => (
                  <Star key={index} size={15} fill={index < submittedRating ? 'currentColor' : 'none'} />
                ))}
              </span>
              <span className="text-sm text-muted">You rated OneEdu {submittedRating} out of 5</span>
            </div>
            <div className="mt-8 flex flex-col-reverse justify-center gap-2.5 sm:flex-row">
              <Button variant="secondary" onClick={resetForm}>
                Share more feedback
              </Button>
              <Button as={Link} to="/dashboard">
                Back to dashboard
              </Button>
            </div>
          </section>
        ) : (
          <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:gap-14">
            <aside>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-forest">Feedback</p>
              <h1 className="mt-3 font-display text-[2.2rem] font-semibold leading-[1.05] tracking-tight text-ink sm:text-[2.6rem]">
                Tell us what to improve.
              </h1>
              <p className="mt-4 text-pretty text-sm leading-relaxed text-muted">
                What is working well, where could OneEdu be clearer, faster or more useful? Every note is read by the
                team.
              </p>

              <dl className="mt-8 space-y-5 border-t border-line pt-6 text-[13px] leading-relaxed">
                <div>
                  <dt className="font-medium text-ink">Be specific</dt>
                  <dd className="mt-1 text-muted">
                    Name the page, course or step you were on so the team can reproduce it quickly.
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-ink">Say what you expected</dt>
                  <dd className="mt-1 text-muted">
                    A short description of the outcome you expected helps more than a general comment.
                  </dd>
                </div>
              </dl>

              <div className="mt-8 flex items-start gap-3 border-t border-line pt-5 text-xs leading-relaxed text-muted">
                <MessageSquare size={15} className="mt-0.5 shrink-0 text-forest" aria-hidden="true" />
                <span>If something is broken or blocking your work, include the page and what happened.</span>
              </div>
            </aside>

            <section className="min-w-0 border-t border-line pt-8 lg:border-l lg:border-t-0 lg:pl-10 lg:pt-0">
              {error ? (
                <Alert tone="error" className="mb-6" onDismiss={() => setError('')}>
                  {error}
                </Alert>
              ) : null}

              <form onSubmit={handleSubmit} noValidate className="space-y-7">
                <fieldset>
                  <legend className="text-sm font-medium text-ink">How would you rate your experience?</legend>
                  <div className="mt-3">
                    <StarRating rating={rating} onChange={setRating} disabled={loading} />
                  </div>
                </fieldset>

                <Field
                  label="Your feedback"
                  htmlFor="feedback-comment"
                  error={fieldError}
                  hint="Be specific about what you liked, what confused you, or what you would like to see next."
                >
                  <Textarea
                    id="feedback-comment"
                    rows={7}
                    value={comment}
                    onChange={(event) => {
                      setComment(event.target.value);
                      if (fieldError) setFieldError('');
                    }}
                    placeholder="What worked well? What could we improve? Any suggestions for new features?"
                    error={fieldError}
                    disabled={loading}
                    required
                  />
                </Field>

                <div className="flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs leading-relaxed text-faint">
                    {comment.trim().length > 0
                      ? `${comment.trim().length} characters written`
                      : 'Your feedback is reviewed by the OneEdu team.'}
                  </p>
                  <Button type="submit" loading={loading} icon={Send} className="sm:min-w-44">
                    {loading ? 'Sending…' : 'Send feedback'}
                  </Button>
                </div>
              </form>
            </section>
          </div>
        )}
      </div>
    </PageTransition>
  );
};

export default Feedback;
