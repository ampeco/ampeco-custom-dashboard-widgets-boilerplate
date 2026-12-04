---
name: create-widget
description: |
  Interactive skill for scaffolding new widget pages in the AMPECO Custom Dashboard
  Widgets Boilerplate. Guides through requirements gathering, API endpoint selection,
  and generates production-ready code following codebase patterns.
  Trigger keywords: "create widget", "new widget", "scaffold widget", "add widget page"
allowed-tools: Read, Write, Edit, Glob, Grep, Bash, Task, AskUserQuestion
---

# Create Widget Skill

This skill helps you create new widget pages for the AMPECO Custom Dashboard Widgets Boilerplate.

---

## Workflow

Follow these 5 steps in order:

### Step 1: Requirements Gathering

Ask the user these questions using `AskUserQuestion`:

**Question 1**: What type of widget do you want to create?

- **Dashboard** - Full page with KPI cards and charts (uses DashboardLayout)
- **Listing** - Paginated data table with search/filter (uses DashboardLayout + SmartTable)
- **Form** - Create or edit resources with validation (uses DashboardLayout + react-hook-form)
- **Widget** - Compact single metric widget for 1/3 width display (uses WidgetLayout)

**Question 2**: What data should this widget display?

- Sessions (charging sessions, consumption stats)
- Charge Points (infrastructure, status monitoring)
- Users (customer management)
- Transactions (payments, billing)
- Other (let user specify)

**Question 3**: What should the route be named?

- Suggest a kebab-case name based on their data choice (e.g., `active-sessions`, `charge-point-status`)

### Step 2: API Endpoint Selection

Use the `ampeco-public-api` skill to find the right endpoint:

1. Read `.claude/skills/ampeco-public-api/SKILL.md` for quick reference
2. Read `.claude/skills/ampeco-public-api/reference/endpoints-index.md` for full endpoint list
3. Present relevant endpoints to the user and confirm their choice
4. Note the endpoint path and version (e.g., `sessions/v1.0`, `charge-points/v2.0`)
5. Every listing is paged with a `cursor` (empty for the first page, then the value from the answer's `links.next` / `links.prev`) and filtered with `filter[fieldName]` in camelCase. A cursor answer carries no `total`, so state a count with `formatPageCount()` from `lib/utils/cursor.ts`: `37`, or `100+` when a next page follows. `page` is deprecated with a sunset date of 1 June 2026

**Common Endpoints:**

| Data Type     | Endpoint                  | Version                                                               |
| ------------- | ------------------------- | --------------------------------------------------------------------- |
| Sessions      | `/api/sessions/v1.0`      | v1.0                                                                  |
| Charge Points | `/api/charge-points/v2.0` | v2.0 (v1.0's listing, read, create, update and delete are deprecated) |
| Users         | `/api/users/v1.0`         | v1.0, v1.1                                                            |
| EVSEs         | `/api/evses/v2.0`         | v2.0, v2.1                                                            |
| Locations     | `/api/locations/v1.0`     | v1.0, v2.0                                                            |
| Transactions  | `/api/transactions/v1.0`  | v1.0                                                                  |

### Step 3: Generate Files

Based on the widget type, create the following files:

| Widget Type | Files to Create                                                  |
| ----------- | ---------------------------------------------------------------- |
| Dashboard   | `app/{name}/page.tsx` + `app/{name}/components/{Name}Client.tsx` |
| Listing     | `app/{name}/page.tsx` + `app/{name}/components/{Name}Client.tsx` |
| Form        | `app/{name}/page.tsx` + `app/{name}/components/{Name}Form.tsx`   |
| Widget      | `app/{name}/page.tsx` (single client component file)             |

Use the templates below, customizing:

- Route name (kebab-case for folders)
- Component name (PascalCase)
- API endpoint path
- Data fields and display logic

### Step 4: Verify Generated Code

After generating files:

1. Run `npm run dev` to verify no build errors
2. Check that the new route loads when the widget is opened from AMPECO with **URL to embed** `http://localhost:3000/{route-name}` (opened directly in a browser tab it shows "JWT token is required", which is expected)
3. Confirm imports resolve correctly

### Step 5: Registration Guidance

Explain to the user how to register their widget in AMPECO:

1. **Deploy the widget** to a publicly accessible URL (Vercel, AWS, etc.)
2. **In AMPECO Back Office**, go to **Marketplace > Custom Widgets**
3. **Create a new widget** with:
   - **Name**: A descriptive name for the widget
   - **URL**: `https://your-domain.com/{route-name}`
   - **Width**: Full width or 1/3 (the only two the back office offers)
   - **Height**: `auto`, so the widget is shown at the height its page reports
   - **Apply standard widget padding**: leave on. It gives the page the back office's own 24 px, and a generated page adds no padding of its own
   - **Resource Type**: Dashboard, Charge Point, User, etc.
4. **Enable impersonation** if the widget needs user-scoped data filtering
5. **Add to a dashboard** to see it in action

---

## Templates

Pages do not check for the JWT themselves. `WidgetTokenProvider` in `app/layout.tsx` renders a page's content only once the widget has a token (from the URL or by postMessage), and shows the "JWT token is required" message otherwise. Fetch data in Client Components with the hooks from `@/lib/hooks`: with postMessage delivery a page has no token while it renders on the server.

Pages do not report their height either. `PageHeightReporter`, also in `app/layout.tsx`, tells AMPECO how tall the page is so a widget set to Height "auto" fits its content. A generated page needs no code for it, and must not give its own layout a minimum height of the window: a page held at the window's height can only ever grow.

Pages do not style themselves either. `app/globals.css` already gives every page the back office's typeface (Nunito Sans, 14 px, medium weight, served by the widget), its grey scale and its dark mode colours. So a generated page:

- sets no font, no text colour and no page background, and never loads a font from Google — the Content Security Policy blocks that request, and the font silently never arrives
- writes `gray-*` for greys, never `slate-*`. The back office's slate scale is defined under Tailwind's `gray` name, so `text-gray-500` is already the right colour
- adds no padding around itself. The back office pads the card already, 24 px from **Apply standard widget padding**, and padding in the page is added inside that one

### Dashboard Template

**Server Component: `app/{name}/page.tsx`**

```tsx
/**
 * {Name} Dashboard Page
 *
 * {Description of what this dashboard displays}
 */

import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { {Name}Client } from "./components/{Name}Client";

interface {Name}PageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function {Name}Page({
  searchParams,
}: {Name}PageProps) {
  const params = await searchParams;
  return (
    <DashboardLayout searchParams={params}>
      <{Name}Client />
    </DashboardLayout>
  );
}
```

**Client Component: `app/{name}/components/{Name}Client.tsx`**

```tsx
"use client";

/**
 * {Name} Client Component
 *
 * Client-side component with TanStack Query data fetching
 */

import { useGet } from "@/lib/hooks";
import { Card, Loader, Message } from "@ampeco/ampeco-ui";
import {
  FIRST_PAGE_CURSOR,
  formatPageCount,
  pageRecords,
} from "@/lib/utils/cursor";

export function {Name}Client() {
  const {
    data: response,
    isLoading,
    error,
  } = useGet("/api/{endpoint}", {
    per_page: 100,
    cursor: FIRST_PAGE_CURSOR,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader size="sm" />
      </div>
    );
  }

  if (error) {
    return (
      <Message
        text={
          "Error loading data: " +
          (error instanceof Error ? error.message : "Unknown error")
        }
      />
    );
  }

  const data = pageRecords(response);
  // A cursor answer carries no total, so this is what the first page holds,
  // stated as `100+` when a next page follows.
  const count = formatPageCount(response);

  return (
    <div className="grid md:grid-cols-12 gap-4">
      {/* KPI Card - Full width */}
      <Card header="Items" showFooter={false} className="md:col-span-12">
        <div className="flex items-baseline">
          <span className="text-3xl font-bold">{count}</span>
          <span className="ml-2 text-sm text-gray-500">items</span>
        </div>
      </Card>

      {/* Add more cards and charts as needed */}
    </div>
  );
}
```

---

### Listing Template

**Server Component: `app/{name}/page.tsx`**

```tsx
/**
 * {Name} Listing Page
 *
 * Displays paginated table of {description}
 */

import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { {Name}Client } from "./components/{Name}Client";

interface {Name}PageProps {
  searchParams: Promise<{
    token?: string;
    [key: string]: string | string[] | undefined;
  }>;
}

export default async function {Name}Page({
  searchParams,
}: {Name}PageProps) {
  const params = await searchParams;
  return (
    <DashboardLayout searchParams={params}>
      <{Name}Client />
    </DashboardLayout>
  );
}
```

**Client Component: `app/{name}/components/{Name}Client.tsx`**

```tsx
"use client";

/**
 * {Name} Client Component
 *
 * Client-side component for displaying paginated data table
 */

import { useState } from "react";
import { useGet } from "@/lib/hooks";
import { SmartTable, Loader, Message } from "@ampeco/ampeco-ui";
import { CursorPagination } from "@/app/listings/components/CursorPagination";
import {
  FIRST_PAGE_CURSOR,
  formatPageCount,
  nextCursor,
  pageRecords,
  prevCursor,
} from "@/lib/utils/cursor";

export function {Name}Client() {
  // The cursor of the page being shown. Empty is the first page; every other
  // value came out of an answer's own links, never built here.
  const [cursor, setCursor] = useState(FIRST_PAGE_CURSOR);
  const perPage = 10;

  const {
    data: response,
    isLoading,
    error,
  } = useGet("/api/{endpoint}", {
    per_page: perPage,
    cursor,
  });

  const data = pageRecords(response);
  // There is no total, so this states what the page holds, with a `+` when a
  // next page follows.
  const count = formatPageCount(response);

  // Define table columns
  const columns = [
    { key: "id", label: "ID" },
    { key: "name", label: "Name" },
    { key: "status", label: "Status" },
    // Add more columns based on your data
  ];

  return (
    <div className="mb-12">
      <h2>{Name}</h2>

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader size="sm" />
        </div>
      ) : error ? (
        <div className="flex items-center justify-center py-12">
          <Message
            text={
              "Error loading data: " +
              (error instanceof Error ? error.message : "Unknown error")
            }
          />
        </div>
      ) : (
        <>
          <p>Showing {count} item(s)</p>

          {data.length === 0 ? (
            <div className="py-8 text-center text-lg">No items found</div>
          ) : (
            <SmartTable data={data} columns={columns} />
          )}

          <CursorPagination
            prevCursor={prevCursor(response)}
            nextCursor={nextCursor(response)}
            onNavigate={setCursor}
          />
        </>
      )}
    </div>
  );
}
```

---

### Form Template

**Server Component: `app/{name}/page.tsx`**

```tsx
/**
 * {Name} Form Page
 *
 * Form for creating/editing {description}
 */

import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { {Name}Form } from "./components/{Name}Form";

interface {Name}PageProps {
  searchParams: Promise<{
    id?: string;
    token?: string;
    [key: string]: string | string[] | undefined;
  }>;
}

export default async function {Name}Page({ searchParams }: {Name}PageProps) {
  const params = await searchParams;
  return (
    <DashboardLayout searchParams={params}>
      <{Name}Form />
    </DashboardLayout>
  );
}
```

**Client Component: `app/{name}/components/{Name}Form.tsx`**

```tsx
"use client";

/**
 * {Name} Form Component
 *
 * Form with react-hook-form and zod validation
 */

import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useState } from "react";
import { usePost, usePatch } from "@/lib/hooks";
import { useQueryClient } from "@tanstack/react-query";
import {
  Button,
  Card,
  Input,
  Select,
  Message,
} from "@ampeco/ampeco-ui";
import type { SelectOption } from "@ampeco/ampeco-ui";

// Zod validation schema
const formSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  status: z.string().min(1, "Please select a status"),
  // Add more fields as needed
});

type FormData = z.infer<typeof formSchema>;

const statusOptions: SelectOption<string>[] = [
  { label: "Select a status", value: "" },
  { label: "Active", value: "active" },
  { label: "Inactive", value: "inactive" },
];

interface {Name}FormProps {
  initialData?: FormData;
  id?: string;
}

export function {Name}Form({ initialData, id }: {Name}FormProps) {
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const createMutation = usePost("/api/{endpoint}", {
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ampeco", "api", "/api/{endpoint}"] });
      setSubmitSuccess(true);
      setSubmitError(null);
    },
    onError: (error) => {
      setSubmitError(error instanceof Error ? error.message : "Failed to create");
      setSubmitSuccess(false);
    },
  });

  const updateMutation = usePatch("/api/{endpoint}", {
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ampeco", "api", "/api/{endpoint}"] });
      setSubmitSuccess(true);
      setSubmitError(null);
    },
    onError: (error) => {
      setSubmitError(error instanceof Error ? error.message : "Failed to update");
      setSubmitSuccess(false);
    },
  });

  const {
    handleSubmit,
    formState: { errors, isSubmitting },
    control,
    setValue,
    reset,
  } = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: initialData || {
      name: "",
      status: "",
    },
  });

  const watchedValues = useWatch({ control });

  const onSubmit = async (data: FormData) => {
    if (id) {
      await updateMutation.mutateAsync({ id, data });
    } else {
      await createMutation.mutateAsync(data);
    }
  };

  const handleReset = () => {
    reset();
    setSubmitSuccess(false);
    setSubmitError(null);
  };

  return (
    <Card showHeader={false} showFooter={false}>
      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input
            label="Name"
            inputType="text"
            placeholder="Enter name"
            value={watchedValues.name || ""}
            onChange={(value) => setValue("name", value)}
            error={!!errors.name}
            errorMsg={errors.name?.message}
            required
            className="mb-4"
          />

          <Select
            label="Status"
            value={watchedValues.status || null}
            onChange={(value) => {
              const newValue = Array.isArray(value) ? value[0] : value;
              setValue("status", newValue || "");
            }}
            options={statusOptions}
            error={!!errors.status}
            errorMsg={errors.status?.message}
            required
            className="mb-4"
          />
        </div>

        <div className="flex gap-2 mt-4">
          <Button type="submit" variant="filled" loading={isSubmitting}>
            {id ? "Update" : "Create"}
          </Button>
          <Button type="button" variant="outline" onClick={handleReset}>
            Reset
          </Button>
        </div>

        {submitSuccess && (
          <p className="text-green-600 my-4">
            {id ? "Updated" : "Created"} successfully!
          </p>
        )}

        {submitError && (
          <Message text={submitError} />
        )}
      </form>
    </Card>
  );
}
```

---

### Widget Template (Single File)

**Client Component: `app/{name}/page.tsx`**

```tsx
/**
 * {Name} Widget Page
 *
 * Single metric widget with auto-refresh (for 1/3 width display)
 */

"use client";

import { useGet } from "@/lib/hooks";
import { WidgetLayout } from "@/components/layout/WidgetLayout";
import { Card, Loader, Message } from "@ampeco/ampeco-ui";
import { FIRST_PAGE_CURSOR, formatPageCount } from "@/lib/utils/cursor";

export default function {Name}Page() {
  const {
    data: response,
    isLoading,
    error,
  } = useGet(
    "/api/{endpoint}",
    { per_page: 100, cursor: FIRST_PAGE_CURSOR },
    {
      refetchInterval: 30 * 1000, // Auto-refresh every 30 seconds
    }
  );

  // A cursor answer has no total: this is what the first page holds, stated as
  // `100+` when a next page follows.
  const count = formatPageCount(response);

  return (
    <WidgetLayout>
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader size="sm" />
        </div>
      ) : error ? (
        <Message
          text={
            "Error loading data: " +
            (error instanceof Error ? error.message : "Unknown error")
          }
        />
      ) : (
        <Card header="{Display Name}" showHeader showFooter={false}>
          <div className="text-4xl font-bold">{count}</div>
        </Card>
      )}
    </WidgetLayout>
  );
}
```

---

## Available UI Components

From `@ampeco/ampeco-ui`:

- **Layout**: `Card`
- **Data Display**: `SmartTable`, `Loader`, `Message`, and `CursorPagination` from `app/listings/components/` (the library's `Pagination` needs a total, which a cursor answer does not have)
- **Forms**: `Input`, `Select`, `Checkbox`, `Radio`, `RadioGroup`, `Toggle`, `DatePicker`, `Textarea`, `Button`

## Available Hooks

From `@/lib/hooks`:

- `useGet(endpoint, params?, options?)` - Fetch data
- `usePost(endpoint, options?)` - Create resources
- `usePatch(endpoint, options?)` - Update resources
- `usePut(endpoint, options?)` - Replace resources
- `useDelete(endpoint, options?)` - Delete resources

## Directory Structure After Scaffolding

```
app/
  {your-widget-name}/
    page.tsx                    # Server component (or client for Widget type)
    components/
      {YourWidgetName}Client.tsx  # Client component (Dashboard/Listing)
      {YourWidgetName}Form.tsx    # Form component (Form type only)
```
