import { nowIso } from "../../lib/http.js";
import { sanitizeFilename, sha256Hex } from "../../lib/util.js";
import { extractMenuFromFile, menuColors, structureMenuText } from "./claude-reader.js";
import { assertMenuRendered, buildDesignedMenuHtml, buildMenuDraftHtml, loadLogoDataUri } from "./design.js";
import { fetchMenuSource, getInputValue, loadPreparedPayload } from "./inputs.js";
import { completeStep, loadProject } from "../../workflows/runner.js";
import { menuPreviewChoice } from "../../marketing/public-preview.js";
import { loadRegenerationNote } from "../../approvals/actions.js";
import { applyMenuChange } from "../menu-care/menu-edit.js";
import { designStyle } from "./menu-designs.js";

async function runGenerateMenuDraftStep(targetStep, env) {
  if (!env.ASSETS) {
    throw new Error(
      "R2 ASSETS binding is not available"
    );
  }
  const preparedPayload = await loadPreparedPayload(
    targetStep,
    env
  );
  const project = await loadProject(
    targetStep.project_id,
    env
  );
  if (!project) {
    throw new Error(
      "Production project could not be loaded"
    );
  }
  const menuSource = getInputValue(
    preparedPayload.inputs,
    "menu_source"
  );
  const menuFile = getInputValue(
    preparedPayload.inputs,
    "menu_file"
  );
  if (!menuSource && !menuFile) {
    throw new Error(
      "A menu link or menu file is required to generate the menu draft"
    );
  }
  const businessName = getInputValue(
    preparedPayload.inputs,
    "business_name"
  ) || project.business_name;
  const brandColors = getInputValue(
    preparedPayload.inputs,
    "brand_colors"
  );
  // An uploaded PDF/photo takes priority: it is what the owner chose to send.
  const source = menuFile ? await extractMenuFromFile(menuFile, env) : await fetchMenuSource(
    menuSource
  );
  if (!source.menu && env.ANTHROPIC_API_KEY) {
    const read = await structureMenuText(source.text, env);
    source.menu = read.menu;
    source.extraction = read.extraction;
  }
  // The design, Customize settings and, when the buyer edited them there, the items and prices from the free
  // preview (Nov 14, 2026: editing in the Customize window). Their own edit wins over the file's read.
  const choice = await menuPreviewChoice(env, project.order_id).catch(() => null);
  if (choice?.menu) source.menu = { ...(source.menu || { unreadable: "" }), sections: choice.menu.sections, notes: choice.menu.notes,
    // The allergen check ticked in Customize (Dec 1, 2026) carries to the live menu with its date.
    ...(choice.menu.allergens_checked ? { allergens_checked: choice.menu.allergens_checked } : {}) };
  // The owner's "Request changes" note (owner, Nov 12, 2026: "What good is the request changes if no one ever sees
  // it or does anything about it?"). It is applied to the menu that was read, the way Menu Care applies a
  // customer's change: only what the note asks for, nothing invented. What happened goes on the next approval
  // email (package.js): applied with a one-line summary, or why it could not be.
  const regeneration = await loadRegenerationNote(env, targetStep.project_id).catch(() => null);
  if (regeneration?.note && source.menu && env.ANTHROPIC_API_KEY) {
    try {
      // Every change asked for so far, in order: the menu is read from the file again each time.
      const asked = regeneration.notes.length > 1 ? regeneration.notes.map((n, i) => `${i + 1}. ${n}`).join("\n") : regeneration.note;
      const change = await applyMenuChange(env, { menu: source.menu, requestText: asked,
        scope: { entityType: "PROJECT", entityId: targetStep.project_id, correlationId: targetStep.workflow_run_id } });
      if (change.understood && !change.problems.length && change.diff.length) {
        source.menu = change.menu;
        source.owner_change = { note: regeneration.note, applied: true, summary: change.summary };
      } else {
        source.owner_change = { note: regeneration.note, applied: false, reason: (change.problems[0] || (change.diff.length ? "" : "nothing in the menu changed") || change.summary || "the request was not clear").slice(0, 300) };
      }
    } catch (error) {
      source.owner_change = { note: regeneration.note, applied: false, reason: (error instanceof Error ? error.message : String(error)).slice(0, 300) };
    }
  }
  // A redone draft is a new version (1 the first time), so the earlier one is kept as it was and never reused.
  const draftVersion = 1 + Number(regeneration?.count || 0);
  // The menu generator (Nov 7, 2026): the design chosen in the free preview, with its logo, colour and line under
  // the name. What the order itself was given (logo, colours) comes first.
  const chosen = choice?.design && choice.design !== "yours" ? choice.design : null;
  const orderLogo = await loadLogoDataUri(getInputValue(preparedPayload.inputs, "logo"), env).catch(() => null);
  const logoDataUri = orderLogo || choice?.logoDataUri || null;
  // The preview's logo comes with its measurement and the buyer's "Logo background" choice; a logo given with the
  // order is unmeasured (design.js: a JPEG gets a border, anything else is left as is).
  const logo = orderLogo ? null : choice?.logoDataUri ? { info: choice.custom?.logo_info || null, mode: choice.custom?.logo_bg || "auto" } : null;
  const draftHtml = source.menu ? buildDesignedMenuHtml({
    // The name as the buyer set it in the preview's Customize, and whether their logo already shows it.
    businessName: choice?.custom?.name || businessName,
    hideName: choice?.custom?.hide_name === true,
    // A generator design keeps its own colours; the order's colour (or the preview's Customize colour) is only its
    // highlight. The buyer's own design takes the order's colours, else the menu's printed ones, as before.
    brandColors: chosen ? "" : brandColors || menuColors(source.menu),
    highlight: chosen ? brandColors || choice?.custom?.color || "" : choice?.custom?.color || "",
    menu: source.menu,
    logoDataUri,
    ...(chosen ? { style: designStyle(chosen, source.menu) } : {}),
    subtitle: choice?.custom?.subtitle,
    logo
  }) : buildMenuDraftHtml({
    businessName,
    brandColors,
    sourceUrl: source.resolved_url,
    menuText: source.text
  });
  if (source.menu) assertMenuRendered(draftHtml, source.menu);
  const encodedDraft = new TextEncoder().encode(
    draftHtml
  );
  const checksum = await sha256Hex(
    encodedDraft
  );
  const existingDeliverable = await env.DB.prepare(`
        SELECT
          d.id AS deliverable_id,
          d.asset_id,
          d.version,
          a.storage_key,
          a.original_filename,
          a.mime_type,
          a.size_bytes,
          a.checksum
        FROM deliverables d
        JOIN assets a
          ON a.id =
            d.asset_id
        WHERE
          d.project_id = ?
          AND d.deliverable_type =
            'MENU_DRAFT'
          AND d.version = ?
        LIMIT 1
      `).bind(
    project.id,
    draftVersion
  ).first();
  if (existingDeliverable) {
    const output2 = {
      generated_at: nowIso(),
      reused_existing: true,
      source: {
        requested_url: source.requested_url,
        resolved_url: source.resolved_url,
        content_type: source.content_type
      },
      asset: {
        id: existingDeliverable.asset_id,
        storage_provider: "R2",
        storage_key: existingDeliverable.storage_key,
        original_filename: existingDeliverable.original_filename,
        mime_type: existingDeliverable.mime_type,
        size_bytes: Number(
          existingDeliverable.size_bytes || 0
        ),
        checksum: existingDeliverable.checksum
      },
      deliverable: {
        id: existingDeliverable.deliverable_id,
        type: "MENU_DRAFT",
        version: Number(
          existingDeliverable.version
        ),
        status: "DRAFT"
      }
    };
    await completeStep(
      targetStep,
      output2,
      env
    );
    return output2;
  }
  const assetId = crypto.randomUUID();
  const deliverableId = crypto.randomUUID();
  const filenameBase = sanitizeFilename(
    businessName
  );
  const originalFilename = `${filenameBase}-menu-draft-v${draftVersion}.html`;
  const storageKey = [
    "customers",
    project.customer_id,
    "projects",
    project.id,
    "deliverables",
    "menu-draft",
    `v${draftVersion}`,
    `${assetId}.html`
  ].join("/");
  const timestamp = nowIso();
  await env.ASSETS.put(
    storageKey,
    encodedDraft,
    {
      httpMetadata: {
        contentType: "text/html; charset=utf-8"
      },
      customMetadata: {
        assetId,
        projectId: project.id,
        orderId: project.order_id,
        customerId: project.customer_id,
        businessId: project.business_id || "",
        deliverableType: "MENU_DRAFT",
        version: String(draftVersion),
        originalFilename
      }
    }
  );
  let assetInserted = false;
  try {
    await env.DB.prepare(`
        INSERT INTO assets (
          id,
          business_id,
          customer_id,
          project_id,
          asset_type,
          storage_provider,
          storage_key,
          original_filename,
          mime_type,
          size_bytes,
          checksum,
          status,
          uploaded_at,
          validated_at,
          approved_for_use,
          is_customer_supplied,
          rights_confirmed,
          metadata_json
        )
        VALUES (
          ?,
          ?,
          ?,
          ?,
          'DELIVERABLE',
          'R2',
          ?,
          ?,
          'text/html',
          ?,
          ?,
          'VALID',
          ?,
          ?,
          1,
          0,
          1,
          ?
        )
      `).bind(
      assetId,
      project.business_id || null,
      project.customer_id,
      project.id,
      storageKey,
      originalFilename,
      encodedDraft.byteLength,
      checksum,
      timestamp,
      timestamp,
      JSON.stringify({
        generated_by: "MENU_MADE_AUTOMATION",
        workflow_run_id: targetStep.workflow_run_id,
        workflow_step_id: targetStep.workflow_step_id,
        workflow_key: targetStep.workflow_key,
        workflow_version: Number(
          targetStep.workflow_version
        ),
        source_url: source.resolved_url,
        source_content_type: source.content_type,
        deliverable_type: "MENU_DRAFT",
        deliverable_version: draftVersion
      })
    ).run();
    assetInserted = true;
    await env.DB.prepare(`
        INSERT INTO deliverables (
          id,
          project_id,
          asset_id,
          deliverable_type,
          version,
          status,
          customer_visible,
          created_at
        )
        VALUES (
          ?,
          ?,
          ?,
          'MENU_DRAFT',
          ${draftVersion},
          'DRAFT',
          0,
          ?
        )
      `).bind(
      deliverableId,
      project.id,
      assetId,
      timestamp
    ).run();
  } catch (error) {
    if (assetInserted) {
      try {
        await env.DB.prepare(`
            DELETE FROM assets
            WHERE id = ?
          `).bind(assetId).run();
      } catch {
      }
    }
    try {
      await env.ASSETS.delete(
        storageKey
      );
    } catch {
    }
    throw error;
  }
  const output = {
    generated_at: timestamp,
    reused_existing: false,
    source: {
      requested_url: source.requested_url,
      resolved_url: source.resolved_url,
      content_type: source.content_type,
      ...source.extraction ? { extraction: source.extraction } : {},
      ...source.owner_change ? { owner_change: source.owner_change } : {}
    },
    asset: {
      id: assetId,
      storage_provider: "R2",
      storage_key: storageKey,
      original_filename: originalFilename,
      mime_type: "text/html",
      size_bytes: encodedDraft.byteLength,
      checksum
    },
    deliverable: {
      id: deliverableId,
      type: "MENU_DRAFT",
      version: draftVersion,
      status: "DRAFT",
      customer_visible: false
    }
  };
  await completeStep(
    targetStep,
    output,
    env
  );
  return output;
}

export {
  runGenerateMenuDraftStep
};
