import { motion as Motion, useReducedMotion } from 'framer-motion';
import { motionTokens } from '../lib/motion';

const PageTransition = ({ children }) => {
  const reduceMotion = useReducedMotion();

  return (
    <Motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        reduceMotion
          ? { duration: 0 }
          : { duration: motionTokens.duration.route, ease: motionTokens.ease.editorial }
      }
      className="w-full"
    >
      {children}
    </Motion.div>
  );
};

export default PageTransition;
