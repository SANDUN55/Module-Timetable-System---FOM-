# Department colors

The faculty palette lives only in [departmentColors.js](../mts-frontend/src/utils/departmentColors.js). Edit that file and rebuild the frontend to change the colors; no database color column or color synchronization is needed.

The module's selected convener determines its color. Authenticated responses include `batch_module.chair.department`; public responses expose only `convener_department.directory_source_id` and `name` for this purpose. Lecturer and batch colors are not used to choose a module's department color.

The shared mapper matches canonical department names and known aliases, then the source directory division ID. This supports local department primary keys that differ from division IDs and directory copies with duplicated division names. Unknown or unassigned departments keep the existing default styling.

The same mapping supplies light pastel calendar backgrounds, dark foregrounds, popup accents, public module cards, and dashboard module links. Original department colors remain on borders and accents. Draft and scheduled events retain distinct border styles. Holiday and laboratory-availability colors keep their existing meanings.

Run `npm test` and `npm run test:browser` in `mts-frontend` to verify the palette and rendered colors. `ConvenerDepartmentTest` checks that API metadata follows a changed convener while excluding private public-profile fields.
