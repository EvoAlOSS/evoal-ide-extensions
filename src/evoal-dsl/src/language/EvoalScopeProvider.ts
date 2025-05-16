import { AstNode, AstNodeDescription, AstUtils, DefaultScopeProvider, ReferenceInfo, Scope } from "langium";
import { DefinitionModule, Import, isConstantDefinition, isDataDescription, isDefinitionModule, isFunctionDefinition, isProblemInstance, isTypeDefinition } from "./generated/ast.js";
//import { join } from "path";

export class EvoalScopeProvider extends DefaultScopeProvider {
    //temporarily hardcoded path to definitions folder
    //static definitions_path:string = "/Users/laurenpaul/Documents/dfki/evoal-core/evoal/definitions";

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
        //const currentFolder = document.uri;
        //const evoalLibPath = URI.file("/Users/laurenpaul/Documents/dfki/evoal-core/evoal/definitions");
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

    /**
     * Build a qualified name for a model node
     */
    private getQualifiedName(node: AstNode, name: string|undefined): string {
        let parent: AstNode | undefined = node.$container;
        while (isTypeDefinition(parent) || isDefinitionModule(parent)) {
            // Iteratively prepend the name of the parent namespace
            // This allows us to work with nested namespaces
            name = `${parent.name}.${name}`;
            parent = parent.$container;
        }
        return name ?? "";
    }
}