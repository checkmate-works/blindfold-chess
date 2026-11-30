/**
 * Maximum length of a profile's display name, in characters.
 *
 * It is here, beside the username rules, because both apps' registration
 * forms cap the field with it and the web server checks it again: an input's
 * `maxLength` constrains typing only, so a form that allowed more than the
 * server accepts would invite a name the server then refuses.
 */
export const DISPLAY_NAME_MAX_LENGTH = 50;
