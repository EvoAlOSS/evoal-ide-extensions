import {
    AstNode,
    AstNodeDescription,
    AstUtils,
    DefaultScopeProvider,
    EMPTY_SCOPE,
    ReferenceInfo,
    Scope,
    LangiumCoreServices
} from "langium";
import { Diagnostic, DiagnosticSeverity } from 'vscode-languageserver-types';
import {
    AttributeDefinition,
    ClassDefinition,
    Import,
    isAttribute,
    isClassDefinition,
    isConstantDefinition,
    isDataDescription,
    isDataTypeDefinition,
    isEnumDefinition,
    isEnumLiteralDefinition,
    isFunctionDefinition,
    isForStatement,
    isGeneratorModule,
    isModule,
    isNamedVariable,
    isProblemInstance,
    isTypeDefinition,
    isVariableReference,
    Module,
    ForStatement,
    NamedVariable,
    isInstance,
    Instance,
    isEnumDefinition as isEnumDef,
    isDefinitionReference,
    isArrayType,
    Type,
    EnumDefinition,
    isIntType,
    isRealType,
    isBooleanType,
    isStringType,
    isLiteralType,
    isDataType,
    isVoidType,
    isExpressionType,
} from "./generated/ast.js";
import { EvoalWorkspaceManager, qualifiedNameToRelativePath } from "./EvoalWorkspaceManager.js";

export class EvoalScopeProvider extends DefaultScopeProvider {

    private workspaceManager: EvoalWorkspaceManager;

    constructor(services: LangiumCoreServices) {
        super(services);
        this.workspaceManager = (services as any).shared?.workspace?.WorkspaceManager as EvoalWorkspaceManager;
    }

    // -----------------------------------------------------------------------
    // Main entry point
    // -----------------------------------------------------------------------

    override getScope(context: ReferenceInfo): Scope {
        const document = AstUtils.getDocument(context.container);
        const model = document.parseResult.value;

        console.debug("[EvoalScopeProvider] Calculating scope of " + context.property + " in " + document.uri)
/*
        if (!isModule(model)) {
            return EMPTY_SCOPE
        };
*/
        // ------------------------------------------------------------------
        // 1. Attribute value in an Instance literal
        //    → only the attributes of the referenced ClassDefinition (+ supertypes)
        // ------------------------------------------------------------------
        if (isAttribute(context.container) && context.property === 'definition') {
            return this.scopeForAttributeDefinition(context.container);
        }

        if (isAttribute(context.container) && context.property === 'value') {
            return this.scopeForAttributeValue(context.container);
        }

        // ------------------------------------------------------------------
        // 2. VariableReference (generator / for-loop variables)
        //    → lexical scope: visible NamedVariables at point of use
        // ------------------------------------------------------------------
        if (isVariableReference(context.container) && context.property === 'variable') {
            return this.scopeForVariableReference(context.container);
        }
        

        // ------------------------------------------------------------------
        // 3. General case: local definitions + imports
        // ------------------------------------------------------------------
        const localScope  = this.getLocalScope(model, context);
        const importScope = this.getImportScope(model, context, document);
        return this.createScope(
            [...importScope.getAllElements(), ...localScope.getAllElements()]
        );
    }

    // -----------------------------------------------------------------------
    // Attribute definition scope  (the name left of ':=')
    // -----------------------------------------------------------------------

    private scopeForAttributeDefinition(attribute: AstNode): Scope {
        let container: AstNode | undefined = attribute.$container;
        while (container) {
            const cand = container as any;
            if ('definition' in cand && cand.definition?.ref) {
                const type = cand.definition.ref;
                if (isClassDefinition(type)) {
                    const attrs = this.getAllAttributes(type);
                    const descs = attrs
                        .filter(a => a.name)
                        .map(a => this.descriptions.createDescription(a, a.name!));
                    return this.createScope(descs);
                }
            }
            container = container.$container;
        }
        return EMPTY_SCOPE;
    }

    // -----------------------------------------------------------------------
    // Attribute value scope  (the expression right of ':=')
    //
    // The allowed set of completions depends on the *type* declared for the
    // corresponding AttributeDefinition.
    // -----------------------------------------------------------------------

    private scopeForAttributeValue(attribute: AstNode): Scope {
        const attr = attribute as any;
        const attrDef: AttributeDefinition | undefined = attr.definition?.ref;
        if (!attrDef) return EMPTY_SCOPE;

        return this.scopeForType(attrDef.type, attribute);
    }

    /**
     * Builds a scope that contains only elements compatible with `type`.
     */
    private scopeForType(type: Type | undefined, contextNode: AstNode): Scope {
        if (!type) return EMPTY_SCOPE;

        // array of <elementType>  → delegate to element type
        if (isArrayType(type)) {
            return this.scopeForType(type.elements, contextNode);
        }

        // enum <SomeEnum>  → all literals of that enum
        if (isDefinitionReference(type)) {
            const def = (type as any).definition?.ref;
            if (isEnumDef(def)) {
                return this.scopeForEnum(def as EnumDefinition, contextNode);
            }
            // instance of <SomeClass>  → all instances of that class and subclasses
            if (isClassDefinition(def)) {
                return this.scopeForInstances(def as ClassDefinition, contextNode);
            }
        }

        // Primitive types: int, real, boolean, string – no named-element scope needed;
        // the parser will accept literals directly.  Return empty so we don't
        // pollute completion with irrelevant names.
        if (
            isIntType(type) || isRealType(type) ||
            isBooleanType(type) || isStringType(type) ||
            isLiteralType(type) || isDataType(type) ||
            isVoidType(type) || isExpressionType(type)
        ) {
            return EMPTY_SCOPE;
        }

        return EMPTY_SCOPE;
    }

    /** Scope containing all literals of an enum definition. */
    private scopeForEnum(enumDef: EnumDefinition, contextNode: AstNode): Scope {
        const descs = enumDef.literals
            .filter(l => l.name)
            .map(l => this.descriptions.createDescription(l, l.name!));
        return this.createScope(descs);
    }

    /**
     * Scope containing all Instance nodes whose ClassDefinition is
     * `classDef` or any subclass of it.
     *
     * We walk the global index to find all Instance nodes reachable from
     * loaded documents.
     */
    private scopeForInstances(classDef: ClassDefinition, contextNode: AstNode): Scope {
        const compatibleClasses = this.getAllSubclasses(classDef);
        compatibleClasses.add(classDef);

        const allElements = this.indexManager.allElements().toArray();
        const descs: AstNodeDescription[] = [];
        for (const desc of allElements) {
            const node = desc.node;
            if (!node) continue;
            if (isInstance(node)) {
                const instDef = (node as Instance).definition?.ref;
                if (instDef && compatibleClasses.has(instDef as ClassDefinition)) {
                    descs.push(desc);
                }
            }
        }
        return this.createScope(descs);
    }

    /**
     * Returns all ClassDefinitions that (transitively) extend `base`.
     */
    private getAllSubclasses(base: ClassDefinition): Set<ClassDefinition> {
        const result = new Set<ClassDefinition>();
        // Scan the entire index for ClassDefinitions whose superType chain
        // includes `base`.
        for (const desc of this.indexManager.allElements().toArray()) {
            const node = desc.node;
            if (!node || !isClassDefinition(node)) continue;
            if (this.isSubclassOf(node as ClassDefinition, base)) {
                result.add(node as ClassDefinition);
            }
        }
        return result;
    }

    private isSubclassOf(candidate: ClassDefinition, base: ClassDefinition): boolean {
        let current: ClassDefinition | undefined = candidate.superType?.ref as ClassDefinition | undefined;
        const visited = new Set<ClassDefinition>();
        while (current && !visited.has(current)) {
            if (current === base) return true;
            visited.add(current);
            current = current.superType?.ref as ClassDefinition | undefined;
        }
        return false;
    }

    // -----------------------------------------------------------------------
    // Lexical scope for VariableReference (generator for-loops + pipelines)
    // -----------------------------------------------------------------------

    /**
     * Collects all NamedVariables that are visible at the location of `node`.
     *
     * Visibility rules:
     * - A `for`-loop variable is visible inside the body of that loop and all
     *   nested blocks.
     * - An inner variable with the same name shadows an outer one.
     * - Pipeline definitions declared on the GeneratorModule are always visible.
     */
    private scopeForVariableReference(node: AstNode): Scope {
        const visibleVars = new Map<string, AstNode>();

        // Walk upward through the AST collecting for-loop variables.
        // We process from the outermost scope inward so that inner variables
        // correctly shadow outer ones.
        const scopes: NamedVariable[] = [];
        let current: AstNode | undefined = node.$container;
        while (current) {
            if (isForStatement(current)) {
                const forStmt = current as ForStatement;
                if (forStmt.var?.name) {
                    scopes.unshift(forStmt.var); // prepend so we process outer-first
                }
            }
            current = current.$container;
        }

        // Add outer-to-inner so inner names overwrite outer ones.
        for (const v of scopes) {
            if (v.name) visibleVars.set(v.name, v);
        }

        // Pipeline definitions from the enclosing GeneratorModule are also
        // valid targets for VariableReference (used in ApplyStatement).
        let moduleNode: AstNode | undefined = node;
        while (moduleNode && !isGeneratorModule(moduleNode)) {
            moduleNode = moduleNode.$container;
        }
        if (moduleNode && isGeneratorModule(moduleNode)) {
            for (const pipeline of (moduleNode as any).pipelines ?? []) {
                if (pipeline.name && !visibleVars.has(pipeline.name)) {
                    visibleVars.set(pipeline.name, pipeline);
                }
            }
        }

        const descs = [...visibleVars.entries()].map(([name, n]) =>
            this.descriptions.createDescription(n, name)
        );
        return this.createScope(descs);
    }

    // -----------------------------------------------------------------------
    // Local scope (definitions declared in the same file)
    // -----------------------------------------------------------------------

    private getLocalScope(model: AstNode, context: ReferenceInfo): Scope {
        console.log("[EvoalScopeProvider]   calculating local scope of node ...");

        const document = AstUtils.getDocument(context.container);
        const descriptions: AstNodeDescription[] = [];
        for (const node of AstUtils.streamAllContents(model)) {
            if (
                isTypeDefinition(node) ||
                isConstantDefinition(node) ||
                isFunctionDefinition(node) ||
                isDataDescription(node) ||
                isProblemInstance(node) ||
                isDataTypeDefinition(node) ||
                isEnumDefinition(node) ||
                isEnumLiteralDefinition(node) ||
                isNamedVariable(node)
            ) {
                if (node.name) {
                    const qualifiedName = this.nameProvider.getName(node) ?? node.name;
                    console.log("[EvoalScopeProvider]     " + qualifiedName);
                    descriptions.push(
                        this.descriptions.createDescription(node, qualifiedName, document)
                    );
                }
            }
        }
        return this.createScope(descriptions);
    }

    // -----------------------------------------------------------------------
    // Import scope – resolves names brought in by import statements
    // -----------------------------------------------------------------------

    private getImportScope(model: AstNode, context: ReferenceInfo, document: any): Scope {
        const aliasDescriptions: AstNodeDescription[] = [];

        console.log("[EvoalScopeProvider]   Calculating import scope ...")

        var current : AstNode | undefined = model;
        while(current !== undefined && !isModule(current)) {
            current = current.$container;
        }
        const module : Module = current as Module;

        for (const imp of module.imports) {
            // Emit diagnostics if this import has duplicate/shadow issues.
            this.checkImportForDuplicates(imp, document);

            const fqn       = imp.importedNamespace;
            const all       = this.indexManager.allElements().toArray();

            console.log("[EvoalScopeProvider]     found import of ", imp.language, " -- ", imp.importedNamespace)

//            var resolved : ResolvedFile | undefined = this.workspaceManager.resolveImport(imp.language, fqn);

            for (const desc of all) {
                if (!desc.node) {
                    continue;
                }

                //console.debug("[EvoalScopeProvider]       checking ",  desc.name)
                const descFqn = desc.name;
                if (descFqn === fqn || descFqn.startsWith(fqn + '.')) {
                    const unqualified = descFqn.slice(fqn.length).replace(/^\./, '');
                    
                    if (!unqualified) {
                        continue;
                    }
                    //console.debug("[EvoalScopeProvider] Creating description for ", unqualified)
                    aliasDescriptions.push(
                        this.descriptions.createDescription(desc.node, unqualified)
                    );
                }
            }
        }

        return this.createScope(aliasDescriptions);
    }

    // -----------------------------------------------------------------------
    // Import-time duplicate / shadow diagnostics
    // -----------------------------------------------------------------------

    /**
     * Called the first time a given import is resolved.
     * Emits an error diagnostic if two files at the same tier provide the
     * same qualified name, or a warning if a higher-tier file shadows a
     * lower-tier one.
     */
    private readonly checkedImports = new Set<string>();

    private checkImportForDuplicates(imp: Import, document: any): void {
        if (!this.workspaceManager) return;

        const key = `${imp.language}::${imp.importedNamespace}`;
        if (this.checkedImports.has(key)) return;
        this.checkedImports.add(key);

        const rel = qualifiedNameToRelativePath(imp.importedNamespace, imp.language);
        if (!rel) return;

        const { sameTierDuplicates, shadowedFiles } =
            this.workspaceManager.getDuplicateInfo(rel);

        const diagnostics: Diagnostic[] = [];

        // Determine the source range of this import statement for diagnostics.
        // We fall back to line 0 if CST information is not available.
        const range = (imp.$cstNode?.range) ?? {
            start: { line: 0, character: 0 },
            end:   { line: 0, character: 0 },
        };

        for (const duplicates of sameTierDuplicates) {
            diagnostics.push({
                severity: DiagnosticSeverity.Error,
                range,
                message:
                    `Ambiguous import: '${imp.importedNamespace}' is provided by multiple ` +
                    `files at the same priority level:\n` +
                    duplicates.map(d => `  • ${d.origin}`).join('\n'),
                source: 'evoal',
            });
        }

        for (const shadowed of shadowedFiles) {
            diagnostics.push({
                severity: DiagnosticSeverity.Warning,
                range,
                message:
                    `Import '${imp.importedNamespace}' from ${shadowed.origin} is shadowed ` +
                    `by a higher-priority file.`,
                source: 'evoal',
            });
        }

        if (diagnostics.length > 0 && document?.uri) {
            (this as any).services?.shared?.lsp?.Connection
                ?.sendDiagnostics({ uri: document.uri.toString(), diagnostics });
        }
    }

    // -----------------------------------------------------------------------
    // Helper: collect all attributes including inherited ones
    // -----------------------------------------------------------------------

    getAllAttributes(typeDef: ClassDefinition): AttributeDefinition[] {
        const result: AttributeDefinition[] = [];
        const visited = new Set<ClassDefinition>();

        function collect(current: ClassDefinition | undefined) {
            if (!current || visited.has(current)) return;
            visited.add(current);
            if (Array.isArray(current.attributes)) {
                result.push(...current.attributes);
            }
            collect(current.superType?.ref as ClassDefinition | undefined);
        }

        collect(typeDef);
        return result;
    }
}
