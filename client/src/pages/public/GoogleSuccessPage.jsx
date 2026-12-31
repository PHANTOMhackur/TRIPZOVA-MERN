import useLegacyPage from '../../hooks/useLegacyPage';
import usePageTitle from '../../hooks/usePageTitle';
import { useEffect } from 'react';

export default function GoogleSuccessPage() {
  usePageTitle("Signing you in... | TRIPZOVA");
  useLegacyPage({ styles: [], scripts: [], beforeLoad: undefined });

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/auth/me', {signal: controller.signal})
      .then(response => response.ok ? response.json() : Promise.reject())
      .then(({user}) => {
        localStorage.setItem('tripzovaToken', 'cookie');
        localStorage.setItem('tripzovaUser', JSON.stringify(user));
        window.location.replace(user.role === 'admin' ? '/admin/' : user.role === 'partner' ? '/partner/' : '/');
      })
      .catch(() => { if (!controller.signal.aborted) window.location.replace('/login'); });
    return () => controller.abort();
  }, []);

  return (
    <>
    <div className={"success-card"}>
      <div className={"spinner"} id={"spinner"}></div>
      <h1 id={"statusHeading"}>
        Signing you in...
      </h1>
      <p id={"statusMessage"}>
        Please wait while we finish logging you in with Google.
      </p>
      <div className={"error-box"} id={"errorBox"}>
        <p>
          <a href={"/login"}>
            Back to login
          </a>
        </p>
      </div>
    </div>
    </>
  );
}
