import { describe, expect, it } from 'vitest';

import { EnvError, parseEnv } from './env';

describe('parseEnv', () => {
  it('uses development defaults when nothing is set', () => {
    expect(parseEnv({}, { strict: false })).toEqual({
      appEnv: 'development',
      apiBaseUrl: '/api/v1',
      siteUrl: 'http://localhost:5174',
      defaultPageSize: 30,
    });
  });

  it('treats blank values as not set and trims trailing slashes', () => {
    const env = parseEnv(
      {
        VITE_APP_ENV: '  ',
        VITE_API_BASE_URL: 'https://api.example.com/api/v1/',
        VITE_SITE_URL: 'https://www.example.com/',
      },
      { strict: false },
    );
    expect(env.appEnv).toBe('development');
    expect(env.apiBaseUrl).toBe('https://api.example.com/api/v1');
    expect(env.siteUrl).toBe('https://www.example.com');
  });

  it('refuses a production build without its three required values, naming each', () => {
    expect(() => parseEnv({}, { strict: true })).toThrow(EnvError);
    try {
      parseEnv({}, { strict: true });
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toContain('VITE_APP_ENV');
      expect(message).toContain('VITE_API_BASE_URL');
      expect(message).toContain('VITE_SITE_URL');
    }
  });

  it('accepts a complete production configuration', () => {
    expect(
      parseEnv(
        {
          VITE_APP_ENV: 'production',
          VITE_API_BASE_URL: 'https://api.example.com/api/v1',
          VITE_SITE_URL: 'https://www.example.com',
        },
        { strict: true },
      ).appEnv,
    ).toBe('production');
  });

  it('refuses values of the wrong form', () => {
    expect(() => parseEnv({ VITE_APP_ENV: 'prod' }, { strict: false })).toThrow(/VITE_APP_ENV/);
    expect(() => parseEnv({ VITE_API_BASE_URL: 'api/v1' }, { strict: false })).toThrow(
      /VITE_API_BASE_URL/,
    );
    expect(() => parseEnv({ VITE_SITE_URL: 'not a url' }, { strict: false })).toThrow(
      /VITE_SITE_URL/,
    );
    expect(() => parseEnv({ VITE_DEFAULT_PAGE_SIZE: '0' }, { strict: false })).toThrow(
      /VITE_DEFAULT_PAGE_SIZE/,
    );
  });
});
