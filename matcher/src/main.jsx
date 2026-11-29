import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "./auth.jsx";
import { TasteProvider } from "./taste.jsx";
import App from "./App.jsx";
import "./styles.css";

const basename = (import.meta.env.BASE_URL || "/").replace(/\/$/, "") || undefined;

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <BrowserRouter basename={basename}>
      <AuthProvider>
        <TasteProvider>
          <App />
        </TasteProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
