import { motion as Motion, useReducedMotion } from 'framer-motion';
import { cx } from '../lib/styles';

const AnimatedCard = ({ children, className = '', delay = 0, hover = true, ...props }) => {
  const reduceMotion = useReducedMotion();

  return (
    <Motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={reduceMotion ? { duration: 0 } : { duration: 0.4, delay, ease: 'easeOut' }}
      whileHover={hover && !reduceMotion ? { y: -2 } : undefined}
      className={cx(
        'rounded-card border border-line bg-panel shadow-soft transition-colors duration-200 hover:border-forest/30',
        className
      )}
      {...props}
    >
      {children}
    </Motion.div>
  );
};

export default AnimatedCard;
