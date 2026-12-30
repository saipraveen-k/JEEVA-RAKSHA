'use client';

import { useState, useEffect, useCallback } from 'react';

interface Location {
  lat: number;
  lng: number;
}

interface GeolocationState {
  location: Location | null;
  loading: boolean;
  error: string | null;
  accuracy: number | null;
}

interface UseGeolocationReturn extends GeolocationState {
  fetchLocation: () => Promise<void>;
  clearLocation: () => void;
}

const EMPTY: GeolocationState = { location: null, loading: false, error: null, accuracy: null };

const getPosition = (options: PositionOptions) =>
  new Promise<GeolocationPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });

const messageFor = (error: unknown) => {
  if (!(error instanceof GeolocationPositionError)) return 'Unable to fetch your location';
  switch (error.code) {
    case error.PERMISSION_DENIED:
      return 'Location access denied. Allow location access for this site and try again.';
    case error.POSITION_UNAVAILABLE:
      return 'Location information is unavailable.';
    default:
      return 'Location request timed out. Please try again.';
  }
};

// Never rejects: a failure comes back as a state with an error message.
const locate = async (): Promise<GeolocationState> => {
  if (!navigator.geolocation) {
    return { ...EMPTY, error: 'Geolocation is not supported by your browser' };
  }
  if (!window.isSecureContext) {
    return { ...EMPTY, error: 'Location needs a secure (https) page.' };
  }
  try {
    // Some devices time out in high-accuracy mode, so try again without it.
    const { coords } = await getPosition({ enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }).catch(
      (error: GeolocationPositionError) => {
        if (error.code === error.PERMISSION_DENIED) throw error;
        return getPosition({ enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 });
      }
    );
    return { ...EMPTY, location: { lat: coords.latitude, lng: coords.longitude }, accuracy: coords.accuracy };
  } catch (error) {
    return { ...EMPTY, error: messageFor(error) };
  }
};

export const useGeolocation = (): UseGeolocationReturn => {
  const [state, setState] = useState<GeolocationState>({ ...EMPTY, loading: true });

  // Ask for the location as soon as the page opens
  useEffect(() => {
    let active = true;
    locate().then((result) => {
      if (active) setState(result);
    });
    return () => {
      active = false;
    };
  }, []);

  const fetchLocation = useCallback(async () => {
    setState((prev) => ({ ...prev, loading: true, error: null }));
    const result = await locate();
    // Keep the last known location if a retry fails
    setState((prev) => (result.location ? result : { ...prev, loading: false, error: result.error }));
  }, []);

  const clearLocation = useCallback(() => setState(EMPTY), []);

  return { ...state, fetchLocation, clearLocation };
};
