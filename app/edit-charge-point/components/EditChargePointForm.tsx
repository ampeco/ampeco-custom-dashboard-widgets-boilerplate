"use client";

/**
 * Edit Charge Point Form Component
 *
 * Form for editing charge point resources using PATCH request
 */

import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Button,
  Card,
  Input,
  Select,
  Message,
  Loader,
} from "@ampeco/ampeco-ui";
import type { SelectOption } from "@ampeco/ampeco-ui";
import { useState, useEffect } from "react";
import { useGet, usePatch, useWidgetResource } from "@/lib/hooks";
import { useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { FIRST_PAGE_CURSOR, pageRecords } from "@/lib/utils/cursor";

// Zod validation schema for charge point
const chargePointSchema = z.object({
  name: z.string().min(1, "Name is required"),
  status: z.string().min(1, "Status is required"),
});

type ChargePointFormData = z.infer<typeof chargePointSchema>;

/**
 * The form's fields as a charge point answer holds them. The API returns the
 * record either on its own or wrapped in `data`, so both shapes are read.
 */
function chargePointValues(answer: unknown): ChargePointFormData {
  let record: Record<string, unknown> = {};

  if (answer && typeof answer === "object") {
    const wrapped = answer as { data?: unknown };
    record =
      wrapped.data && typeof wrapped.data === "object"
        ? (wrapped.data as Record<string, unknown>)
        : (answer as Record<string, unknown>);
  }

  return {
    name: (record.name as string) || "",
    status: (record.status as string) || "",
  };
}

// Status options. These are the values `charge-points/v2.0` documents: it
// states a charge point that is fully operative as `enabled`, where v1.0 said
// `active`. A charge point stored as `active` is read back as `enabled`, so an
// option offering `active` would never match what this form loads.
const statusOptions: SelectOption<string>[] = [
  { label: "Select a status", value: "" },
  { label: "Enabled", value: "enabled" },
  { label: "Disabled", value: "disabled" },
  { label: "Out of order", value: "out of order" },
  { label: "Demo", value: "demo" },
];

/**
 * The resource page AMPECO names when this widget is placed on a charge point
 */
const CHARGE_POINT_RESOURCE = "charge_point";

export function EditChargePointForm() {
  const searchParams = useSearchParams();
  const idFromUrl = searchParams.get("id");

  // The record this widget is shown on. Placed under **Resource pages** on a
  // charge point, the token names that charge point, so the form opens it
  // instead of asking the admin to find it again. On a dashboard, and on a
  // resource page about anything else, this is null and nothing changes.
  const { resource, resourceId } = useWidgetResource();
  const chargePointFromPage =
    resource === CHARGE_POINT_RESOURCE ? resourceId : null;

  // Initialize with URL param if present, otherwise allow manual selection
  const [selectedChargePointId, setSelectedChargePointId] = useState<
    string | null
  >(idFromUrl || null);
  const [submittedData, setSubmittedData] =
    useState<ChargePointFormData | null>(null);
  const queryClient = useQueryClient();

  // When URL param changes, update state (e.g., navigating from listings)
  // Using a key-based approach: when idFromUrl changes, we'll rely on the query to refetch
  // and the form will be repopulated via the useEffect below

  // Fetch charge points list for selection
  const {
    data: chargePointsResponse,
    isLoading: isLoadingChargePoints,
    error: chargePointsError,
  } = useGet("/api/charge-points/v2.0", {
    per_page: 100,
    cursor: FIRST_PAGE_CURSOR,
  });

  // Extract charge points array. The listing is paged with a cursor, so this
  // offers the first 100 charge points rather than all of them.
  const chargePoints = pageRecords(chargePointsResponse);

  // Which charge point the form is on. `?id=` still wins, because it is set
  // only when the admin opened this page from the widget's own listing. Then
  // whatever the admin picked from the dropdown, and last the charge point
  // whose page the widget sits on, which is what opens when the admin has
  // picked nothing yet.
  const chargePointIdToFetch =
    idFromUrl || selectedChargePointId || chargePointFromPage;

  // Fetch selected charge point details
  const {
    data: selectedChargePoint,
    isLoading: isLoadingSelected,
    error: selectedError,
  } = useGet(
    chargePointIdToFetch
      ? `/api/charge-points/v2.0/${chargePointIdToFetch}`
      : "",
    {},
    {
      enabled: !!chargePointIdToFetch,
    }
  );

  const {
    handleSubmit,
    formState: { errors, isSubmitting },
    control,
    setValue,
    reset,
  } = useForm<ChargePointFormData>({
    resolver: zodResolver(chargePointSchema),
    defaultValues: {
      name: "",
      status: "",
    },
  });

  const watchedValues = useWatch({ control });

  // Update form when charge point data is loaded
  useEffect(() => {
    if (selectedChargePoint && chargePointIdToFetch) {
      const { name, status } = chargePointValues(selectedChargePoint);

      // Populate form fields with charge point data
      setValue("name", name, { shouldValidate: false });
      setValue("status", status, { shouldValidate: false });
    }
  }, [selectedChargePoint, chargePointIdToFetch, setValue]);

  // PATCH mutation
  const updateMutation = usePatch<
    unknown,
    { id: string; data: ChargePointFormData }
  >("/api/charge-points/v2.0", {
    onSuccess: () => {
      // Invalidate queries to refetch data
      queryClient.invalidateQueries({
        queryKey: ["ampeco", "api", "/api/charge-points/v2.0"],
      });
      const idToInvalidate = chargePointIdToFetch;
      if (idToInvalidate) {
        queryClient.invalidateQueries({
          queryKey: [
            "ampeco",
            "api",
            `/api/charge-points/v2.0/${idToInvalidate}`,
          ],
        });
      }
      setSubmittedData(watchedValues as ChargePointFormData);
    },
  });

  const onSubmit = async (data: ChargePointFormData) => {
    const idToUpdate = chargePointIdToFetch;
    if (!idToUpdate) {
      return;
    }

    try {
      await updateMutation.mutateAsync({
        id: idToUpdate,
        data,
      });
    } catch (error) {
      console.error("Failed to update charge point:", error);
    }
  };

  const handleReset = () => {
    setSelectedChargePointId(null);
    setSubmittedData(null);

    // Clearing the dropdown does not always change which charge point the form
    // is on: `?id=` and the record the widget's page is about both outlive it.
    // When the same charge point stays, the effect above does not run again,
    // so the fields are put back from what is already loaded. Emptying them
    // would leave the admin on a charge point with a blank form and no way to
    // fill it back in.
    const idAfterReset = idFromUrl || chargePointFromPage;

    if (idAfterReset === chargePointIdToFetch && selectedChargePoint) {
      reset(chargePointValues(selectedChargePoint));
      return;
    }

    reset({ name: "", status: "" });
  };

  // Charge point selection options
  const chargePointOptions: SelectOption<string>[] = [
    { label: "Select a charge point", value: "" },
    ...chargePoints.map((cp: unknown) => {
      const chargePoint = cp as Record<string, unknown>;
      const id = chargePoint.id?.toString() || "";
      const name = chargePoint.name?.toString() || `Charge Point ${id}`;
      return { label: name, value: id };
    }),
  ];

  return (
    <div className="flex flex-col gap-4">
      <Card showHeader={false} showFooter={false}>
        {chargePointsError && (
          <div className="mb-4">
            <Message
              text={`Failed to load charge points: ${
                chargePointsError instanceof Error
                  ? chargePointsError.message
                  : "Unknown error"
              }`}
            />
          </div>
        )}

        {isLoadingChargePoints ? (
          <div className="flex justify-center py-8">
            <Loader size="sm" />
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="mb-6" noValidate>
            {/* Charge Point Selection */}
            <div className="mb-4">
              <Select
                label="Select Charge Point"
                value={chargePointIdToFetch}
                onChange={(value) => {
                  const newValue = Array.isArray(value) ? value[0] : value;
                  setSelectedChargePointId(newValue || null);
                  // Reset form to clear previous values - will be repopulated when data loads
                  reset({ name: "", status: "" });
                  setSubmittedData(null); // Clear submitted data
                }}
                options={chargePointOptions}
                className="w-full! mb-4"
              />
            </div>

            {/* Form Fields - Only show when charge point is selected */}
            {chargePointIdToFetch && (
              <>
                {isLoadingSelected ? (
                  <div className="flex justify-center py-8">
                    <Loader size="m" />
                  </div>
                ) : selectedError ? (
                  <div className="mb-4">
                    <Message
                      text={`Failed to load charge point: ${
                        selectedError instanceof Error
                          ? selectedError.message
                          : "Unknown error"
                      }`}
                    />
                  </div>
                ) : (
                  <>
                    <Input
                      label="Name"
                      inputType="text"
                      placeholder="Enter charge point name"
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
                        const newValue = Array.isArray(value)
                          ? value[0]
                          : value;
                        setValue("status", newValue || "");
                      }}
                      options={statusOptions}
                      error={!!errors.status}
                      errorMsg={errors.status?.message}
                      required
                      className="w-full! mb-4"
                    />

                    {updateMutation.isError && (
                      <div className="mb-4">
                        <Message
                          text={`Failed to update: ${
                            updateMutation.error instanceof Error
                              ? updateMutation.error.message
                              : "Unknown error"
                          }`}
                        />
                      </div>
                    )}

                    {submittedData && (
                      <p className="text-green-600 my-4">
                        Charge point updated successfully! Check the console for
                        details.
                      </p>
                    )}

                    {/* Form Actions */}
                    <div className="flex gap-2">
                      <Button
                        type="submit"
                        variant="filled"
                        loading={isSubmitting || updateMutation.isPending}
                      >
                        Update Charge Point
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleReset}
                      >
                        Reset
                      </Button>
                    </div>
                  </>
                )}
              </>
            )}
          </form>
        )}
      </Card>

      {/* Display Submitted Data */}
      {submittedData && (
        <Card
          header="Updated Data"
          showHeader
          showFooter={false}
          showDivider={false}
        >
          <pre>{JSON.stringify(submittedData, null, 2)}</pre>
        </Card>
      )}
    </div>
  );
}
