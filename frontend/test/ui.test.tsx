import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderRoute, SIGNED_IN_USER } from './helpers';

const auth = vi.hoisted(() => ({
  getUserProfile: vi.fn(),
  updateDisplayName: vi.fn(),
  saveRolePreference: vi.fn(),
  logout: vi.fn(),
  isAuthenticated: vi.fn(),
  isCognitoConfigured: vi.fn(),
}));
const api = vi.hoisted(() => ({
  listCases: vi.fn(),
  deleteCase: vi.fn(),
}));

vi.mock('../src/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/auth')>()),
  ...auth,
}));
vi.mock('../src/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api')>()),
  ...api,
}));

function signedIn(user = SIGNED_IN_USER) {
  auth.getUserProfile.mockResolvedValue(user);
  auth.isAuthenticated.mockResolvedValue(true);
}
function signedOut() {
  auth.getUserProfile.mockResolvedValue(null);
  auth.isAuthenticated.mockResolvedValue(false);
}

beforeEach(() => {
  Object.values(auth).forEach((fn) => fn.mockReset());
  Object.values(api).forEach((fn) => fn.mockReset());
  auth.isCognitoConfigured.mockReturnValue(true);
  auth.logout.mockResolvedValue(undefined);
  api.listCases.mockResolvedValue({ cases: [] });
});

describe('Landing page', () => {
  it('renders one h1 with the tagline and a start CTA to the consent screen', async () => {
    signedOut();
    renderRoute('/');
    const h1s = screen.getAllByRole('heading', { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent('Tell us once.');
    expect(h1s[0]).toHaveTextContent('Every claim, ready.');
    const ctas = screen.getAllByRole('link', { name: /start a case, free/i });
    ctas.forEach((a) => expect(a).toHaveAttribute('href', '/start'));
    expect(await screen.findAllByRole('link', { name: /^sign in$/i })).not.toHaveLength(0);
  });

  it('shows every how-it-works step and the sourced statistic', () => {
    signedOut();
    renderRoute('/');
    for (const step of [
      'Photograph the papers',
      'We read them, and you check',
      'See every claim on one map',
      'Enter your details once',
      'We watch the deadline',
    ]) {
      expect(screen.getByRole('heading', { name: step })).toBeInTheDocument();
    }
    expect(screen.getByText('₹1.84 lakh crore')).toBeInTheDocument();
    expect(screen.getByText(/Business Today/)).toBeInTheDocument();
  });

  it('sorts the specimen papers into the claim map', async () => {
    signedOut();
    renderRoute('/');
    await waitFor(
      () => expect(screen.getByTestId('shoebox')).toHaveAttribute('data-sorted', 'true'),
      { timeout: 2000 },
    );
    expect(await screen.findByText('Your claim map', {}, { timeout: 2000 })).toBeInTheDocument();
  });

  it('offers "Go to my cases" to a signed-in visitor', async () => {
    signedIn();
    renderRoute('/');
    expect(await screen.findByRole('link', { name: /go to my cases/i })).toHaveAttribute(
      'href',
      '/profile#cases',
    );
  });

  it('switches to Hindi', async () => {
    signedOut();
    renderRoute('/');
    await userEvent.click(screen.getAllByRole('button', { name: 'हिंदी' })[0]);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('एक बार बताइए।');
    await userEvent.click(screen.getAllByRole('button', { name: 'English' })[0]);
  });

  it('shows the papers photo with alt text, responsive sizes and lazy loading', () => {
    signedOut();
    renderRoute('/');
    const img = screen.getByRole('img', { name: /passbooks and folded papers/i });
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(img).toHaveAttribute('srcset', expect.stringContaining('/papers-800.webp 800w'));
  });

  it('sends unknown URLs to the landing page', () => {
    signedOut();
    renderRoute('/does-not-exist');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Tell us once.');
  });

  it('keeps the consent screen at /start', () => {
    signedOut();
    renderRoute('/start');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      "We're sorry for your loss.",
    );
  });
});

describe('User menu', () => {
  it('shows the initials avatar and opens a menu with profile, cases and sign out', async () => {
    signedIn();
    renderRoute('/');
    const button = await screen.findByRole('button', { name: /account menu for asha devi/i });
    expect(within(button).getByTestId('avatar')).toHaveTextContent('AD');
    expect(button).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(button);
    const menu = screen.getByRole('menu');
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(within(menu).getByRole('menuitem', { name: 'Profile' })).toHaveAttribute(
      'href',
      '/profile',
    );
    expect(within(menu).getByRole('menuitem', { name: 'My cases' })).toHaveAttribute(
      'href',
      '/profile#cases',
    );
  });

  it('closes on Escape and returns focus to the avatar', async () => {
    signedIn();
    renderRoute('/');
    const button = await screen.findByRole('button', { name: /account menu/i });
    await userEvent.click(button);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    expect(button).toHaveFocus();
  });

  it('closes when clicking outside', async () => {
    signedIn();
    renderRoute('/');
    await userEvent.click(await screen.findByRole('button', { name: /account menu/i }));
    await userEvent.click(document.body);
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  });

  it('signs out and shows the Sign in link again', async () => {
    signedIn();
    renderRoute('/');
    await userEvent.click(await screen.findByRole('button', { name: /account menu/i }));
    auth.getUserProfile.mockResolvedValue(null);
    await userEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }));
    expect(auth.logout).toHaveBeenCalledTimes(1);
    expect(await screen.findAllByRole('link', { name: /^sign in$/i })).not.toHaveLength(0);
  });

  it('uses the email initial when the account has no name yet', async () => {
    signedIn({ ...SIGNED_IN_USER, name: '' });
    renderRoute('/');
    const button = await screen.findByRole('button', { name: /account menu for asha/i });
    expect(within(button).getByTestId('avatar')).toHaveTextContent('A');
  });
});

describe('Profile page', () => {
  it('sends signed-out visitors to sign in', async () => {
    signedOut();
    renderRoute('/profile');
    expect(
      await screen.findByRole('heading', { name: /sign in to continue/i }),
    ).toBeInTheDocument();
  });

  it('shows the account, avatar and empty cases state', async () => {
    signedIn();
    renderRoute('/profile');
    expect(await screen.findByRole('heading', { level: 1, name: 'Asha Devi' })).toBeInTheDocument();
    expect(screen.getByText('Email verified')).toBeInTheDocument();
    expect(await screen.findByText(/not started a case yet/i)).toBeInTheDocument();
  });

  it('saves a new name to the account and updates the header avatar', async () => {
    signedIn();
    auth.updateDisplayName.mockImplementation(async (n: string) => n.trim());
    renderRoute('/profile');
    const input = await screen.findByLabelText('Your name');
    await userEvent.clear(input);
    await userEvent.type(input, 'Sunita Sharma');
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(auth.updateDisplayName).toHaveBeenCalledWith('Sunita Sharma');
    expect(await screen.findByText('Profile saved.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Sunita Sharma');
    expect(
      within(screen.getByRole('button', { name: /account menu/i })).getByTestId('avatar'),
    ).toHaveTextContent('SS');
  });

  it('shows a clear error for an invalid name without calling the server', async () => {
    signedIn();
    renderRoute('/profile');
    const input = await screen.findByLabelText('Your name');
    await userEvent.clear(input);
    await userEvent.type(input, 'Asha 99');
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/numbers aren't allowed/i);
    expect(auth.updateDisplayName).not.toHaveBeenCalled();
  });

  it('shows an error when the save fails', async () => {
    signedIn();
    auth.updateDisplayName.mockRejectedValue(new Error('NetworkError'));
    renderRoute('/profile');
    const input = await screen.findByLabelText('Your name');
    await userEvent.clear(input);
    await userEvent.type(input, 'Sunita');
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn't save your profile/i);
  });

  it('only stores the role on the device when the name is unchanged', async () => {
    signedIn();
    renderRoute('/profile');
    await userEvent.selectOptions(await screen.findByLabelText('How you use Ek Baar'), 'helper');
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(auth.updateDisplayName).not.toHaveBeenCalled();
    expect(auth.saveRolePreference).toHaveBeenCalledWith('helper');
  });

  it('lists cases and deletes one after confirmation', async () => {
    signedIn();
    api.listCases.mockResolvedValue({
      cases: [
        {
          caseId: 'c1',
          language: 'en',
          deceased: { name: 'Ramesh Kumar', dateOfDeath: '2026-10-01' },
        },
      ],
    });
    api.deleteCase.mockResolvedValue({ deleted: true });
    renderRoute('/profile');
    expect(await screen.findByText('Ramesh Kumar')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open case' })).toHaveAttribute('href', '/case/c1/map');

    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));
    expect(api.deleteCase).toHaveBeenCalledWith('c1');
    await waitFor(() => expect(screen.queryByText('Ramesh Kumar')).not.toBeInTheDocument());
  });

  it('shows an error and keeps the case when delete fails', async () => {
    signedIn();
    api.listCases.mockResolvedValue({
      cases: [
        { caseId: 'c1', language: 'en', deceased: { name: 'Ramesh Kumar', dateOfDeath: '' } },
      ],
    });
    api.deleteCase.mockRejectedValue(new Error('500'));
    renderRoute('/profile');
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn't delete this case/i);
    expect(screen.getByText('Ramesh Kumar')).toBeInTheDocument();
  });

  it('shows a retry when cases fail to load', async () => {
    signedIn();
    api.listCases.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ cases: [] });
    renderRoute('/profile');
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn't load your cases/i);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/not started a case yet/i)).toBeInTheDocument();
  });

  it('signs out from the profile page', async () => {
    signedIn();
    renderRoute('/profile');
    await screen.findByRole('heading', { level: 1, name: 'Asha Devi' });
    auth.getUserProfile.mockResolvedValue(null);
    auth.isAuthenticated.mockResolvedValue(false);
    const buttons = screen.getAllByRole('button', { name: 'Sign out' });
    await userEvent.click(buttons[buttons.length - 1]);
    expect(auth.logout).toHaveBeenCalled();
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Tell us once.');
  });
});
