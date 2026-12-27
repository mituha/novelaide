import { invoke as e } from "@tauri-apps/api/core";
// guest-js/index.ts
async function t(t) {
	return await e("plugin:novelaid-metadata|scan_project", { projectPath: t });
}
async function n(t, n) {
	return await e("plugin:novelaid-metadata|index_documents", {
		projectPath: t,
		documents: n
	});
}
async function r(t) {
	await e("plugin:novelaid-metadata|index_document", { document: t });
}
async function i() {
	return await e("plugin:novelaid-metadata|get_metadata_cache");
}
async function a(t) {
	return await e("plugin:novelaid-metadata|get_entities", { category: t });
}
async function o() {
	return await e("plugin:novelaid-metadata|get_ruby_dictionary");
}
async function s() {
	return await e("plugin:novelaid-metadata|get_calibration_context");
}
async function c(t, n) {
	await e("plugin:novelaid-metadata|update_file_metadata", {
		path: t,
		metadata: n
	});
}
export { s as getCalibrationContext, a as getEntities, i as getMetadataCache, o as getRubyDictionary, r as indexDocument, n as indexDocuments, t as scanProject, c as updateFileMetadata };

//# sourceMappingURL=index.js.map