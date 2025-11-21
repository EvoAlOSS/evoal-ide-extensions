import { AstNode, AstNodeDescription, AstUtils, DefaultScopeProvider, EMPTY_SCOPE, ReferenceInfo, Scope } from "langium";
import { AttributeDefinition, DefinitionModule, Import, isAttribute, isConstantDefinition, 
    isDataDescription, isDataTypeDefinition, 
    isFunctionDefinition, isProblemInstance, 
    isTypeDefinition,
    TypeDefinition} from "./generated/ast.js";

export class EvoalScopeProvider extends DefaultScopeProvider {

    override getScope(context: ReferenceInfo): Scope {
        const document = AstUtils.getDocument(context.container);
        const model = document.parseResult.value as DefinitionModule;
    
        if (isAttribute(context.container) && context.property === 'definition') {
            const attribute = context.container;
            let container: AstNode | undefined = attribute.$container;
    
            // Walk up to find a container with a 'definition' reference
            while (container) {
                const candidate = container as any;
                if ('definition' in candidate && candidate.definition?.ref) {
                    const type = candidate.definition.ref;
                    if (isTypeDefinition(type)) {
                        const attributes = this.getAllAttributes(type);
                        const descriptions = attributes
                            .filter(attr => attr.name)
                            .map(attr => this.descriptions.createDescription(attr, attr.name!));
                        return this.createScope(descriptions);
                    }
                }
                container = container.$container;
            }
    
            return EMPTY_SCOPE;
        }
    
        // local scope resolves unqualified names
        const localScope = this.getLocalScope(model, context);
    
        // imports from global scope, but needs to deal with fully qualified name issue
        const importScope = this.getImportScope(model, context);
    
        // combine local and imported scope descriptions
        const allDescriptions = [
            ...importScope.getAllElements(),
            ...localScope.getAllElements()
        ];
        return this.createScope(allDescriptions);
    }

    getAllAttributes(typeDef: TypeDefinition): AttributeDefinition[] {
        const result: AttributeDefinition[] = [];
        const visited = new Set<TypeDefinition>();
    
        function collect(current: TypeDefinition | undefined) {
            if (!current || visited.has(current)) return;
            visited.add(current);
            //console.log(current.$type);
    
            if (Array.isArray(current.attributes)) {
                result.push(...current.attributes);
            } else {
                //console.log("attributes are not an array");
                //console.log(current.$type);
            }
    
            collect(current.superType?.ref);
        }
    
        collect(typeDef);
        return result;
    }
    
    

    private getLocalScope(model: AstNode, context: ReferenceInfo): Scope {
        const document = AstUtils.getDocument(context.container);
        const descriptions: AstNodeDescription[] = [];
    
        for (const node of AstUtils.streamAllContents(model)) {
            if (
                isTypeDefinition(node) || 
                isConstantDefinition(node) || 
                isFunctionDefinition(node) ||
                isDataDescription(node) || 
                isProblemInstance(node) || 
                isDataTypeDefinition(node)
            ) {
                //console.log("in local scope provision")
                if (node.name) {
                    // Create an AstNodeDescription with unqualified name
                    descriptions.push(this.descriptions.createDescription(node, node.name, document));
                }
            }
        }
    
        return this.createScope(descriptions);
    }
    

    private getImportScope(model: DefinitionModule, context: ReferenceInfo): Scope {
        const importedNamespaces = new Set<string>();
        const imports: Import[] = model.imports;
    
        for (const imp of imports) {
            importedNamespaces.add(imp.importedNamespace);
        }
    
        const all = this.indexManager.allElements().toArray();
        const aliasDescriptions: AstNodeDescription[] = [];
    
        for (const desc of all) {
            if (!desc.node) continue;
            const fqn = desc.name;
            for (const namespace of importedNamespaces) {
                if (fqn.startsWith(namespace)) {
                    const unqualified = fqn.split('.').pop();
                    if (!unqualified) continue;
    
                    const alias = this.descriptions.createDescription(
                        desc.node,
                        unqualified
                    );
    
                    aliasDescriptions.push(alias);
                    break; 
                }
            }
        }
    
        return this.createScope(aliasDescriptions);
    }
    
    /*
    override getScope(context: ReferenceInfo): Scope {
        // Get the document from the context container
        const document = AstUtils.getDocument(context.container);
        
        // Cast the document's parse result to the specific module type (DefinitionModule)
        const definitionModel = document.parseResult.value as DefinitionModule;
    
    
        // If imports are present, we need both imported and exported nodes
        if (definitionModel.imports && definitionModel.imports.length > 0) {
            // Add the exported nodes from the global scope
            const globalExports = this.getExportedNodesFromGlobalScope(context);

            // Add the internal (local) imported nodes from the current file
            const internalImports = this.getImportedNodesFromCurrentFile(context);
            return this.createScope(globalExports.concat(internalImports));
        } else {
            // If no imports are present, just resolve references from the current file
            const internalImports = this.getImportedNodesFromCurrentFile(context);
            return this.createScope(internalImports);
        }
    }

    private getExportedNodesFromGlobalScope(context: ReferenceInfo): AstNodeDescription[] {
        const document = AstUtils.getDocument(context.container);
        const definitionModel = document.parseResult.value as DefinitionModule;//a technicality to access the imports
        const imports:Import[] = definitionModel.imports;
        const import_paths:string[] = [];
        for (let i of imports) {
            let extension:string = (i.language=="data")?".ddl":".dl";
            let path = i.importedNamespace.replaceAll(".", "/");
            let import_file = path+extension;
            import_paths.push(import_file); //add path plus file extension
        }

        const allElements = this.indexManager.allElements().toArray();
    
        const filtered = allElements.filter(desc => {
            const docUri = desc.documentUri;
            const docPath = docUri.toString();
            for (const expected of import_paths) {
                if (docPath.endsWith(expected)) {
                    return true;
                }
            }
            return false;
        });
    
        return filtered;
    }
    

    private getImportedNodesFromCurrentFile(context: ReferenceInfo): AstNodeDescription[] {
        // Get the current document (i.e., current file)
        const document = AstUtils.getDocument(context.container);
        
        // Get the model (AST) of the current file
        const model = document.parseResult.value;
    
        // Initialize an array to collect node descriptions
        const descriptions: AstNodeDescription[] = [];
    
        // Go through all nodes in the current file
        for (const childNode of AstUtils.streamAllContents(model)) {
            // Check for TypeDefinitions (or other types you are interested in)
            if (isTypeDefinition(childNode) || isConstantDefinition(childNode) || isFunctionDefinition(childNode)
                    || isProblemInstance(childNode) || isDataDescription(childNode)) {
                // If it's a type definition, create a description for it
                const fullyQualifiedName = this.getQualifiedName(childNode, childNode.name);
                descriptions.push(this.descriptions.createDescription(childNode, fullyQualifiedName, document));
                descriptions.push(this.descriptions.createDescription(childNode, childNode.name, document));
            }
        }
        return descriptions;
    }
        */

    /**
     * Build a qualified name for a model node
     */
    /*
    private getQualifiedName(node: AstNode, name: string|undefined): string {
        let parent: AstNode | undefined = node.$container;
        while (isTypeDefinition(parent) || isDefinitionModule(parent)) {
            // Iteratively prepend the name of the parent namespace
            // This allows us to work with nested namespaces
            name = `${parent.name}.${name}`;
            parent = parent.$container;
        }
        return name ?? "";
    }*/
}