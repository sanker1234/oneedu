import { useState } from 'react';
import { CheckCircle2, Send, Star } from 'lucide-react';
import API from '../api/axios';
import { Alert, Button, Field, Textarea } from './ui';
import { cx, friendlyError } from '../lib/styles';

const FeedbackForm = () => {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);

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
      setSubmitted(true);
    } catch (err) {
      setError(friendlyError(err, 'Failed to submit feedback. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  if (submitted) {
    return (
      <section className="border-y border-line py-12 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-forest/25 bg-forest/[0.06] text-forest">
          <CheckCircle2 size={26} aria-hidden="true" />
        </span>
        <h3 className="mt-5 font-display text-2xl font-semibold tracking-tight text-ink">
          Thank you for the feedback.
        </h3>
        <p className="mx-auto mt-2 max-w-md text-pretty text-sm leading-relaxed text-muted">
          Your response has been recorded and helps improve OneEdu for everyone.
        </p>
      </section>
    );
  }

  return (
    <section className="border-t border-line pt-8">
      <h3 className="font-display text-2xl font-semibold tracking-tight text-ink">Share your experience</h3>
      {error ? (
        <Alert tone="error" className="mt-4" onDismiss={() => setError('')}>
          {error}
        </Alert>
      ) : null}
      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-6">
        <fieldset>
          <legend className="text-sm font-medium text-ink">How would you rate your experience?</legend>
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Rating from 1 to 5 stars">
            {[1, 2, 3, 4, 5].map((value) => {
              const active = rating >= value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => setRating(value)}
                  disabled={loading}
                  aria-label={`${value} star${value === 1 ? '' : 's'}`}
                  aria-pressed={rating === value}
                  className={cx(
                    'flex h-11 w-11 items-center justify-center rounded-md border transition-colors disabled:opacity-60',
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
        </fieldset>

        <Field label="Detailed feedback" htmlFor="feedback-form-comment" error={fieldError}>
          <Textarea
            id="feedback-form-comment"
            rows={4}
            value={comment}
            onChange={(event) => {
              setComment(event.target.value);
              if (fieldError) setFieldError('');
            }}
            placeholder="Tell us what you like or how we can improve…"
            error={fieldError}
            disabled={loading}
            required
          />
        </Field>

        <Button type="submit" loading={loading} icon={Send} className="w-full sm:w-auto">
          {loading ? 'Sending…' : 'Send feedback'}
        </Button>
      </form>
    </section>
  );
};

export default FeedbackForm;
