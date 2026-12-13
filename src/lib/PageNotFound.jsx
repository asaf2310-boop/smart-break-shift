import { Link, useLocation } from "react-router-dom";
import { Home } from "lucide-react";

export default function PageNotFound() {
  const location = useLocation();
  const pageName = decodeURIComponent(location.pathname.substring(1));

  return (
    <div className="relative min-h-screen flex items-center justify-center p-6 bg-slate-50" dir="rtl">
      <div className="max-w-md w-full text-center space-y-6">
        <div className="space-y-2">
          <p className="text-7xl font-light text-slate-400" aria-hidden="true">404</p>
          <div className="h-0.5 w-16 bg-slate-200 mx-auto" />
        </div>
        <div className="space-y-3">
          <h1 className="text-2xl font-medium text-slate-800">הדף לא נמצא</h1>
          <p className="text-slate-600 leading-relaxed">
            הכתובת <span className="font-medium text-slate-700" dir="ltr">“/{pageName}”</span> לא קיימת במערכת.
          </p>
        </div>
        <div className="pt-4">
          <Link
            to="/"
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:border-slate-300 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-slate-500"
          >
            <Home className="w-4 h-4" aria-hidden="true" />
            חזרה לדף הראשי
          </Link>
        </div>
      </div>
    </div>
  );
}
