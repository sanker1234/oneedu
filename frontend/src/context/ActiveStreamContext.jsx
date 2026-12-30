import { createContext, useContext, useEffect, useMemo, useState } from 'react';

const ActiveStreamContext = createContext({
  activeStreamId: '',
  setActiveStreamId: () => {},
});

export const ActiveStreamProvider = ({ children }) => {
  const [activeStreamId, setActiveStreamId] = useState('');
  const value = useMemo(() => ({ activeStreamId, setActiveStreamId }), [activeStreamId]);

  return (
    <ActiveStreamContext.Provider value={value}>
      {children}
    </ActiveStreamContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useActiveStream = () => useContext(ActiveStreamContext);

// eslint-disable-next-line react-refresh/only-export-components
export const useDeclareActiveStream = (streamId) => {
  const { setActiveStreamId } = useActiveStream();

  useEffect(() => {
    if (!streamId) return undefined;
    setActiveStreamId(String(streamId));
    return () => setActiveStreamId('');
  }, [setActiveStreamId, streamId]);
};
