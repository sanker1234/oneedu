import { Link } from 'react-router-dom';
import { ArrowLeft, Check } from 'lucide-react';
import { Brand, Eyebrow } from './ui';

const AuthLayout = ({ eyebrow, title, description, aside, children, footer }) => {
  const { image, imageAlt, heading, points = [], caption } = aside || {};

  return (
    <div className="relative bg-canvas">
      <div className="mx-auto grid min-h-[calc(100dvh-4rem)] max-w-[1440px] lg:grid-cols-[1.02fr_0.98fr]">
        {/* Form column */}
        <div className="flex flex-col px-5 pb-16 pt-10 sm:px-10 lg:px-16 lg:pt-16">
          <div className="lg:hidden">
            <Brand className="w-fit" />
          </div>

          {/* Compact mobile image band */}
          {image ? (
            <div className="relative mt-8 overflow-hidden rounded-sheet border border-line lg:hidden">
              <img src={image} alt={imageAlt} className="photo-warm h-36 w-full object-cover" loading="lazy" />
              <div className="absolute inset-0 bg-gradient-to-r from-ink/70 via-ink/25 to-transparent" />
              {heading ? (
                <p className="absolute bottom-4 left-4 right-10 font-display text-lg font-semibold leading-snug text-cream">
                  {heading}
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="mx-auto flex w-full max-w-[27rem] flex-1 flex-col justify-center pt-8 lg:pt-0">
            <div className="hidden lg:block">
              <Brand className="w-fit" />
            </div>

            {eyebrow ? <Eyebrow className="mt-0 lg:mt-10">{eyebrow}</Eyebrow> : null}

            <h1 className="mt-3 text-balance font-display text-page-title-mobile font-semibold text-ink sm:text-page-title">
              {title}
            </h1>
            {description ? <p className="mt-4 text-pretty text-sm leading-relaxed text-muted">{description}</p> : null}

            <div className="mt-8">{children}</div>

            {footer ? <div className="mt-8">{footer}</div> : null}

            <Link
              to="/"
              className="mt-8 inline-flex min-h-11 w-fit items-center gap-2 text-meta text-muted transition-colors duration-micro ease-standard hover:text-ink"
            >
              <ArrowLeft size={14} aria-hidden="true" /> Back to the OneEdu homepage
            </Link>
          </div>
        </div>

        {/* Editorial aside */}
        {image ? (
          <aside className="relative hidden p-6 lg:block">
            <div className="relative h-full min-h-[40rem] overflow-hidden rounded-sheet-lg border border-line bg-raised">
              <img src={image} alt={imageAlt} className="photo-warm absolute inset-0 h-full w-full object-cover" loading="lazy" />
              <div className="absolute inset-0 bg-gradient-to-t from-forest-600/95 via-forest-600/45 to-forest-600/5" />

              <div className="absolute inset-x-0 bottom-0 p-9 text-cream xl:p-10">
                {caption ? (
                  <p className="text-eyebrow font-semibold uppercase text-cream/80">{caption}</p>
                ) : null}
                {heading ? (
                  <p className="mt-3 max-w-sm text-balance font-display text-section-title-sm font-semibold text-cream xl:text-section-title">
                    {heading}
                  </p>
                ) : null}

                {points.length > 0 ? (
                  <ul className="mt-8 space-y-3 border-t border-cream/15 pt-6">
                    {points.map((point) => (
                      <li key={point} className="flex items-start gap-3 text-meta leading-relaxed text-cream/85">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cream/15 text-cream">
                          <Check size={12} aria-hidden="true" />
                        </span>
                        {point}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  );
};

export default AuthLayout;
