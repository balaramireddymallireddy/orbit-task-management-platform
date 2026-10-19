import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import ProtectedRoute from '../routes/ProtectedRoute.jsx';

const mockUseAuth = vi.fn();
vi.mock('../features/auth/AuthContext.jsx', () => ({ useAuth: () => mockUseAuth() }));

describe('ProtectedRoute', () => {
  it('redirects to login when unauthenticated', () => {
    mockUseAuth.mockReturnValue({ user: null });
    render(
      <MemoryRouter initialEntries={['/secret']}>
        <Routes>
          <Route path="/login" element={<div>Login screen</div>} />
          <Route path="/secret" element={<ProtectedRoute><div>Secret</div></ProtectedRoute>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('Login screen')).toBeInTheDocument();
  });

  it('renders children when authenticated', () => {
    mockUseAuth.mockReturnValue({ user: { id: '1', name: 'A' } });
    render(
      <MemoryRouter initialEntries={['/secret']}>
        <Routes>
          <Route path="/secret" element={<ProtectedRoute><div>Secret</div></ProtectedRoute>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('Secret')).toBeInTheDocument();
  });
});
