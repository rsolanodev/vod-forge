import React from 'react';
import { Composition, staticFile } from 'remotion';
import { EditPlanSchema, type EditPlan } from '../shared/index.js';
import {
  LongForm,
  LongFormPropsSchema,
  type LongFormProps,
} from './compositions/LongForm.js';
import {
  ShortForm,
  ShortFormPropsSchema,
  type ShortFormProps,
} from './compositions/ShortForm.js';
import { FALLBACK_EDIT_PLAN } from './default-plan.js';

async function loadStudioEditPlan(fallback: EditPlan): Promise<EditPlan> {
  if (fallback.projectId !== 'vod-forge-placeholder') {
    return fallback;
  }
  try {
    const response = await fetch(staticFile('edit-plan.json'));
    if (!response.ok) return fallback;
    const raw = (await response.json()) as unknown;
    return EditPlanSchema.parse(raw);
  } catch {
    return fallback;
  }
}

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition<typeof LongFormPropsSchema, LongFormProps>
        id="LongForm"
        component={LongForm}
        schema={LongFormPropsSchema}
        fps={FALLBACK_EDIT_PLAN.fps}
        width={1920}
        height={1080}
        durationInFrames={Math.max(
          1,
          Math.round(FALLBACK_EDIT_PLAN.longForm.durationSec * FALLBACK_EDIT_PLAN.fps),
        )}
        defaultProps={{
          plan: FALLBACK_EDIT_PLAN,
        }}
        calculateMetadata={async ({ props }) => {
          const plan = await loadStudioEditPlan(props.plan);
          return {
            fps: plan.fps,
            width: plan.formats.longForm.width,
            height: plan.formats.longForm.height,
            durationInFrames: Math.max(1, Math.round(plan.longForm.durationSec * plan.fps)),
            props: {
              ...props,
              plan,
            },
          };
        }}
      />

      <Composition<typeof ShortFormPropsSchema, ShortFormProps>
        id="ShortForm"
        component={ShortForm}
        schema={ShortFormPropsSchema}
        fps={FALLBACK_EDIT_PLAN.fps}
        width={1080}
        height={1920}
        durationInFrames={Math.max(
          1,
          Math.round(
            (FALLBACK_EDIT_PLAN.shorts[0]?.durationSec ?? 10) * FALLBACK_EDIT_PLAN.fps,
          ),
        )}
        defaultProps={{
          plan: FALLBACK_EDIT_PLAN,
          shortIndex: 0,
          showSafeZoneGuides: false,
        }}
        calculateMetadata={async ({ props }) => {
          const plan = await loadStudioEditPlan(props.plan);
          const safeIndex = Math.min(
            Math.max(0, props.shortIndex),
            Math.max(0, plan.shorts.length - 1),
          );
          const shortPlan = plan.shorts[safeIndex];
          const durationSec = shortPlan?.durationSec ?? 10;

          return {
            fps: plan.fps,
            width: plan.formats.shortForm.width,
            height: plan.formats.shortForm.height,
            durationInFrames: Math.max(1, Math.round(durationSec * plan.fps)),
            props: {
              ...props,
              plan,
              shortIndex: safeIndex,
            },
          };
        }}
      />
    </>
  );
};
