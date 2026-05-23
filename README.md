# Sirou — Universal Schema-Driven Routing Engine

**Zero-boilerplate, framework-agnostic routing with build-time AOT compilation.**

Sirou decouples your application views from underlying framework routers. Define your routes once in a JSON schema, and Sirou generates the wiring for React Router, Next.js App Router, Expo Router, and React Native CLI (React Navigation).

---

## Quick Start

### 1. Install

```bash
npm install sirou
```

### 2. Create `routes-schema.json`

```json
[
  {
    "path": "/",
    "filePath": "./src/views/Home",
    "componentKey": "Home"
  },
  {
    "path": "/user/:id",
    "filePath": "./src/views/UserProfile",
    "componentKey": "UserProfile"
  },
  {
    "path": "/admin",
    "filePath": "./src/views/AdminPanel",
    "componentKey": "AdminPanel",
    "requireAuth": true,
    "allowedRoles": ["admin", "superadmin"]
  },
  {
    "path": "*",
    "filePath": "./src/views/NotFound",
    "componentKey": "NotFound"
  }
]
```

### 3. Compile

```bash
npx sirou
```

This generates `.sirou/registry.js` — a static import map with zero dynamic strings.

### 4. Wire Your Framework

#### React SPA (React Router v6/v7)

```tsx
import { createSirouRouter } from "sirou/react";
import { RouterProvider } from "react-router-dom";
import { componentRegistry, routeManifest } from "./.sirou/registry";
import { UniversalAuthProvider } from "sirou/auth";

const router = createSirouRouter(componentRegistry, routeManifest);

function App() {
  return (
    <UniversalAuthProvider initialState={{ isAuthenticated: false, role: null }}>
      <RouterProvider router={router} />
    </UniversalAuthProvider>
  );
}
```

#### Next.js App Router

```tsx
// app/[[...slug]]/page.tsx
import { createNextEngine } from "sirou/next";
import { componentRegistry, routeManifest } from "../../.sirou/registry";

const SirouPage = createNextEngine(componentRegistry, routeManifest);
export default SirouPage;
```

#### Expo Router

The compiler auto-generates pass-through files in `app/`:

```bash
npx sirou  # Generates app/*.generated.tsx
```

Add to `.gitignore`:
```
app/*.generated.tsx
```

#### React Native CLI (React Navigation)

```tsx
import { NavigationContainer } from "@react-navigation/native";
import { createSirouNativeStack, createSirouLinkingConfig } from "sirou/native-cli";
import { componentRegistry, routeManifest } from "./.sirou/registry";
import { UniversalAuthProvider } from "sirou/auth";

const AppNavigator = createSirouNativeStack(componentRegistry, routeManifest);
const linking = createSirouLinkingConfig(routeManifest, "myapp");

function App() {
  return (
    <UniversalAuthProvider initialState={{ isAuthenticated: false, role: null }}>
      <NavigationContainer linking={linking}>
        <AppNavigator />
      </NavigationContainer>
    </UniversalAuthProvider>
  );
}
```

---

## Universal Primitives

### `useUniversalNavigate()`

```tsx
import { useUniversalNavigate } from "sirou/components";

function MyComponent() {
  const nav = useUniversalNavigate();
  return <button onClick={() => nav.to("/user/42")}>View Profile</button>;
}
```

Auto-detects the runtime and delegates to:
- Next.js → `useRouter().push()`
- React Router → `useNavigate()`
- Expo Router → `router.push()`
- React Navigation → `navigation.navigate()`

### `<UniversalLink>`

```tsx
import { UniversalLink } from "sirou/components";

function Nav() {
  return (
    <UniversalLink href="/about" className="nav-link">
      About Us
    </UniversalLink>
  );
}
```

- **Web**: Renders `<a>` tag for SEO crawlability and native link context menus
- **Native**: Renders `<TouchableOpacity>` with navigation

---

## Authentication & Authorization

### Auth Provider

```tsx
import { UniversalAuthProvider, useAuth } from "sirou/auth";

// Wrap your app
<UniversalAuthProvider initialState={{ isAuthenticated: true, role: "admin" }}>
  <App />
</UniversalAuthProvider>

// Consume anywhere
function Profile() {
  const { isAuthenticated, role, setAuthState } = useAuth();
  // ...
}
```

### Security Guard

Routes with `requireAuth: true` are automatically protected. The `SecurityGuard`:

1. **Unauthenticated access** → Renders null, redirects to `/login`
2. **Wrong role** → Renders null, redirects to `/`
3. **Authorized** → Renders the component

No layout flashing — view construction is killed before any child mounts.

---

## Security

- **Prototype Pollution Protection**: All query/param parsing uses `Object.create(null)` and blocks `__proto__`, `constructor`, `prototype` keys
- **No `eval()` or `new Function()`**: Component lookup uses strict object literal maps only
- **Input Sanitization**: Null bytes, control characters, and code injection patterns are stripped
- **Frozen Outputs**: All params and query objects are `Object.freeze()`'d

---

## CLI Reference

```
npx sirou [options]

Options:
  -s, --schema <path>    Schema file path (default: routes-schema.json)
  -r, --root <path>      Project root (default: cwd)
  -o, --output <path>    Output directory (default: .sirou)
  -c, --clean            Clean previous output before compiling
  -v, --verbose          Enable detailed logging
  -h, --help             Show help
```

---

## View Component Contract

All routed components receive a standardized `params` prop:

```tsx
import type { RouteComponentProps } from "sirou";

function UserProfile({ params }: RouteComponentProps) {
  return <h1>User ID: {params.id}</h1>;
}

export default UserProfile;
```

---

## Architecture

```
routes-schema.json → CLI Compiler (AOT) → .sirou/registry.js
                                        → app/*.generated.tsx (Expo)

Runtime:
  registry.js → [Adapter] → [SecurityGuard] → [Your Component]
                  ↑
           React / Next / Expo / Native CLI
```

## License

MIT
