/**
 * Quill ürün açıklaması — boş HTML ve eski escape kayıtları.
 */
(function (global) {
    'use strict';

    function quillHtmlNormalize(html) {
        var s = (html || '').trim();
        if (!s) {
            return '';
        }
        if (/^<p>(\s|&nbsp;|<br\s*\/?>)*<\/p>$/i.test(s)) {
            return '';
        }
        return s;
    }

    function quillHtmlLegacyDecode(html) {
        var s = (html || '').trim();
        if (!s) {
            return '';
        }
        if (s.indexOf('&lt;') !== -1 || s.indexOf('&gt;') !== -1 || (s.indexOf('&amp;') !== -1 && s.indexOf('<') === -1)) {
            var ta = document.createElement('textarea');
            ta.innerHTML = s;
            s = ta.value;
        }
        return quillHtmlNormalize(s);
    }

    function quillEditorSetHtml(editor, html) {
        if (!editor || !editor.root) {
            return;
        }
        var clean = quillHtmlLegacyDecode(html);
        if (!clean) {
            editor.setText('');
            return;
        }
        editor.root.innerHTML = clean;
    }

    function quillEditorGetHtml(editor) {
        if (!editor || !editor.root) {
            return '';
        }
        return quillHtmlNormalize(editor.root.innerHTML);
    }

    global.gmQuillHtmlNormalize = quillHtmlNormalize;
    global.gmQuillHtmlLegacyDecode = quillHtmlLegacyDecode;
    global.gmQuillEditorSetHtml = quillEditorSetHtml;
    global.gmQuillEditorGetHtml = quillEditorGetHtml;
})(typeof window !== 'undefined' ? window : globalThis);
